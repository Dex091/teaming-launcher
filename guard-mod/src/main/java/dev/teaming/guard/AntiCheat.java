package dev.teaming.guard;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.tags.BlockTags;
import net.minecraft.world.effect.MobEffects;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.ai.attributes.Attributes;
import net.minecraft.world.level.ClipContext;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;
import net.neoforged.bus.api.EventPriority;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.event.entity.player.AttackEntityEvent;
import net.neoforged.neoforge.event.entity.player.PlayerEvent;
import net.neoforged.neoforge.event.level.BlockEvent;
import net.neoforged.neoforge.event.tick.ServerTickEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Серверный античит: всё считается по данным сервера, клиент обмануть его не может.
 * Пороги нарочно мягкие: лучше пропустить слабый чит, чем выгнать честного игрока.
 */
final class AntiCheat {
	private static final Logger LOG = LoggerFactory.getLogger("teaming-guard");

	static final class Settings {
		String _readme = "Действие для каждой проверки: off — выключена, log — пишет в лог сервера и операторам в чат, kick — ещё и выгоняет. "
				+ "Движение и бой выгоняют после flagsToKick нарушений за минуту, остальное — сразу.";
		boolean hideOres = true; // руда (и модовая из тега c:ores), закрытая со всех сторон, уходит игрокам как камень (X-ray видит пустоту)
		boolean fakeOres = false; // лагает сервер («Can't keep up»), поэтому выключено; ещё и закрытая порода ниже y=64 уходит случайной рудой (как engine-mode 2 в Paper): X-ray видит кашу
		String clientInject = "log"; // javaagent, моды в обход папки mods, известные чит-клиенты в процессе
		String clientXray = "log"; // прозрачные текстуры камня и чужие шейдеры в ресурспаках
		String fly = "log";
		String nofall = "log"; // «стою на земле», когда под ногами пусто
		String speed = "log";
		String reach = "log"; // удар дальше досягаемости (такой удар отменяется)
		String killaura = "log"; // удар за спину, сквозь стену (отменяется), больше maxAttacksPerSecond
		String xrayMining = "log"; // слишком мало породы на жилу алмазов/обломков
		int flagsToKick = 8;
		boolean notifyOps = true;
		double reachTolerance = 0.5;
		double maxSpeed = 0.7; // блоков за тик в среднем за секунду, умножается на бонус скорости игрока
		double maxAttackAngle = 100;
		int maxAttacksPerSecond = 20;
		int xrayMinVeins = 6;
		double xrayMaxStonePerVein = 20;
		int xrayWindowMinutes = 30;
		String msgKick = "Античит Teaming: %s.\nЕсли это ошибка — напиши администрации.";
		String msgInject = "Античит Teaming: в игре найден посторонний код (%s).\nЗапускай игру из лаунчера без -javaagent и чужих модов.";
		String msgXray = "Античит Teaming: X-ray в ресурспаке (%s).\nОтключи этот пак и зайди снова.";
	}

	/** Состояние одного игрока — меняется только в потоке сервера. */
	private static final class State {
		Vec3 last;
		double prevDy, airDrop;
		int cooldown, noGrav, spoof, ice, hIdx, hCount;
		final double[] h = new double[20];
		double hSum;
		final Map<String, Checks.Window> flags = new HashMap<>();
		final Map<String, Long> lastLog = new HashMap<>();
		final Checks.Window attacks = new Checks.Window();
		int veins, filler;
		long miningSince;
		final List<BlockPos> ores = new ArrayList<>();

		void resetMove() {
			noGrav = spoof = hIdx = hCount = 0;
			airDrop = hSum = 0;
			java.util.Arrays.fill(h, 0);
		}
	}

	private final Supplier<Settings> cfg;
	private final Map<UUID, State> states = new ConcurrentHashMap<>();

	AntiCheat(Supplier<Settings> cfg) {
		this.cfg = cfg;
	}

	void register() {
		var bus = NeoForge.EVENT_BUS;
		bus.addListener(ServerTickEvent.Post.class, e -> {
			for (ServerPlayer p : List.copyOf(e.getServer().getPlayerList().getPlayers())) tickMove(p);
		});
		bus.addListener(PlayerEvent.PlayerLoggedOutEvent.class, e -> states.remove(e.getEntity().getUUID()));
		bus.addListener(AttackEntityEvent.class, e -> {
			if (e.getEntity() instanceof ServerPlayer p && !p.isSpectator() && onAttack(p, e.getTarget())) e.setCanceled(true);
		});
		// LOWEST: смотрим только на поломки, которые никто другой не отменил
		bus.addListener(EventPriority.LOWEST, false, BlockEvent.BreakEvent.class, e -> {
			if (!e.isCanceled() && e.getPlayer() instanceof ServerPlayer p) onBreak(p, e.getPos(), e.getState());
		});
	}

	private State state(ServerPlayer p) {
		return states.computeIfAbsent(p.getUUID(), k -> new State());
	}

	static boolean on(String action) {
		return "log".equals(action) || "kick".equals(action);
	}

	/* ─────────── движение: fly, nofall, speed ─────────── */

	private static boolean exempt(ServerPlayer p) {
		return p.isSpectator() || p.getAbilities().mayfly || p.isFallFlying() || p.isPassenger() || p.isAutoSpinAttack() || p.isInLiquid()
				|| p.onClimbable() || p.isInPowderSnow || p.hasEffect(MobEffects.LEVITATION) || p.hasEffect(MobEffects.SLOW_FALLING)
				|| p.isChangingDimension() || p.isSleeping() || p.isDeadOrDying() || p.hurtTime > 0;
	}

	private void tickMove(ServerPlayer p) {
		Settings c = cfg.get();
		if (!on(c.fly) && !on(c.nofall) && !on(c.speed)) return;
		State s = state(p);
		Vec3 pos = p.position();
		if (s.last == null) {
			s.last = pos;
			return;
		}
		double dx = pos.x - s.last.x, dy = pos.y - s.last.y, dz = pos.z - s.last.z;
		s.last = pos;
		// телепорт, жемчуг, смерть; рядом с водой, лестницей, после удара — физика другая, ждём секунду
		if (dx * dx + dy * dy + dz * dz > 100 || exempt(p)) {
			s.cooldown = 20;
			s.resetMove();
			return;
		}
		if (s.cooldown > 0) {
			s.cooldown--;
			s.prevDy = dy;
			return;
		}
		var level = p.level();
		AABB around = p.getBoundingBox().inflate(0.0625).expandTowards(0, -0.55, 0); // как vanilla noBlocksAround
		boolean supported = !level.getBlockStates(around).allMatch(BlockState::isAir)
				|| !level.getEntities(p, around, Entity::canBeCollidedWith).isEmpty(); // лодка, шалкер, гаст
		boolean moved = dx != 0 || dy != 0 || dz != 0; // пустой тик — лаг, пакеты пришли пачкой

		if (supported) {
			s.airDrop = 0;
			s.spoof = 0;
			s.noGrav = 0;
		} else {
			if (dy < 0) s.airDrop -= dy;
			// сервер верит флагу onGround из пакета игрока — на нём держатся NoFall и обход vanilla-кика за полёт
			if (p.onGround()) {
				if (++s.spoof >= 3 || s.airDrop > 3) {
					flag(p, "nofall", c.nofall, String.format("«на земле» в воздухе, падение %.1f бл.", s.airDrop), c.flagsToKick);
					s.spoof = 0;
					s.airDrop = 0;
				}
			} else s.spoof = 0;
			if (moved) {
				if (Checks.gravityIgnored(dy, s.prevDy)) {
					if (++s.noGrav >= 10) {
						flag(p, "fly", c.fly, String.format("в воздухе без гравитации, dy=%.3f", dy), c.flagsToKick);
						s.noGrav = 0;
					}
				} else if (s.noGrav > 0) s.noGrav--;
			}
		}
		if (moved) s.prevDy = dy;

		if (!on(c.speed)) return;
		BlockState under = level.getBlockState(BlockPos.containing(pos.x, pos.y - 0.5, pos.z));
		if (under.getBlock().getFriction() > 0.6f) s.ice = 60; // лёд разгоняет сильнее любого лимита
		else if (s.ice > 0) s.ice--;
		double hor = Math.sqrt(dx * dx + dz * dz);
		s.hSum += hor - s.h[s.hIdx];
		s.h[s.hIdx] = hor;
		s.hIdx = (s.hIdx + 1) % s.h.length;
		if (++s.hCount < s.h.length || s.ice > 0) return;
		double limit = c.maxSpeed * Math.max(1, p.getAttributeValue(Attributes.MOVEMENT_SPEED) / 0.13); // 0.13 — бег без эффектов
		double avg = s.hSum / s.h.length;
		if (avg > limit) {
			flag(p, "speed", c.speed, String.format("%.2f бл./тик при пределе %.2f", avg, limit), c.flagsToKick);
			s.resetMove();
		}
	}

	/* ─────────── бой: reach, killaura ─────────── */

	/** true — удар отменить. */
	private boolean onAttack(ServerPlayer p, Entity target) {
		Settings c = cfg.get();
		State s = state(p);
		boolean cancel = false;
		Vec3 eye = p.getEyePosition();
		AABB box = target.getBoundingBox();
		if (on(c.reach)) {
			// цель у игрока на экране отстаёт на его пинг: расширяем её на путь за это время
			double speed = Math.hypot(target.getX() - target.xo, target.getZ() - target.zo);
			double lag = Math.min(p.connection.latency() / 50.0, 10) * speed + target.getPickRadius();
			if (!p.canInteractWithEntity(box.inflate(lag), c.reachTolerance)) {
				flag(p, "reach", c.reach, String.format("удар с %.2f бл.", Math.sqrt(box.distanceToSqr(eye))), c.flagsToKick);
				cancel = true;
			}
		}
		if (on(c.killaura) && !box.inflate(0.3).contains(eye)) {
			AABB in = box.deflate(0.05);
			Vec3 near = new Vec3(Math.clamp(eye.x, in.minX, in.maxX), Math.clamp(eye.y, in.minY, in.maxY), Math.clamp(eye.z, in.minZ, in.maxZ));
			Vec3 center = box.getCenter();
			Vec3 look = p.getViewVector(1f);
			if (eye.distanceTo(near) > 1.5) {
				double angle = Math.min(angle(look, center.subtract(eye)), angle(look, near.subtract(eye)));
				if (angle > c.maxAttackAngle) flag(p, "killaura", c.killaura, String.format("удар не глядя, угол %.0f°", angle), c.flagsToKick);
			}
			if (blocked(p, eye, center) && blocked(p, eye, near)) {
				flag(p, "killaura", c.killaura, "удар сквозь стену", c.flagsToKick);
				cancel = true;
			}
			int n = s.attacks.add(System.currentTimeMillis(), 1000);
			if (n > c.maxAttacksPerSecond) {
				flag(p, "killaura", c.killaura, n + " ударов в секунду", c.flagsToKick);
				s.attacks.clear();
			}
		}
		return cancel;
	}

	private static double angle(Vec3 a, Vec3 b) {
		return Checks.angleDeg(a.x, a.y, a.z, b.x, b.y, b.z);
	}

	private static boolean blocked(ServerPlayer p, Vec3 from, Vec3 to) {
		return p.level().clip(new ClipContext(from, to, ClipContext.Block.COLLIDER, ClipContext.Fluid.NONE, p)).getType() != HitResult.Type.MISS;
	}

	/* ─────────── X-ray по добыче ─────────── */

	private static boolean rare(BlockState st) {
		return st.is(Blocks.DIAMOND_ORE) || st.is(Blocks.DEEPSLATE_DIAMOND_ORE) || st.is(Blocks.ANCIENT_DEBRIS) || st.is(Blocks.EMERALD_ORE) || st.is(Blocks.DEEPSLATE_EMERALD_ORE);
	}

	private void onBreak(ServerPlayer p, BlockPos pos, BlockState st) {
		Settings c = cfg.get();
		if (!on(c.xrayMining) || p.isCreative()) return;
		State s = state(p);
		long now = System.currentTimeMillis();
		if (now - s.miningSince > c.xrayWindowMinutes * 60_000L) {
			s.veins = s.filler = 0;
			s.ores.clear();
			s.miningSince = now;
		}
		if (st.is(BlockTags.BASE_STONE_OVERWORLD) || st.is(BlockTags.BASE_STONE_NETHER)) s.filler++;
		else if (rare(st)) {
			boolean newVein = s.ores.stream().noneMatch(o -> o.distManhattan(pos) <= 3);
			s.ores.add(pos);
			if (s.ores.size() > 64) s.ores.remove(0);
			if (newVein && Checks.suspiciousMining(++s.veins, s.filler, c.xrayMinVeins, c.xrayMaxStonePerVein))
				flag(p, "xray", c.xrayMining, String.format("за %d мин %d жил редкой руды и всего %d блоков породы", c.xrayWindowMinutes, s.veins, s.filler), 1);
		}
	}

	/* ─────────── нарушения ─────────── */

	private void flag(ServerPlayer p, String check, String action, String detail, int kickAfter) {
		if (!on(action)) return;
		State s = state(p);
		long now = System.currentTimeMillis();
		int n = s.flags.computeIfAbsent(check, k -> new Checks.Window()).add(now, 60_000);
		boolean kick = "kick".equals(action) && n >= kickAfter;
		if (kick || now - s.lastLog.getOrDefault(check, 0L) >= 3000) { // не чаще раза в 3 секунды на проверку
			s.lastLog.put(check, now);
			report(p.level().getServer(), p.getScoreboardName(), check, detail + " (" + n + " за минуту)" + (kick ? " — выгнан" : ""));
		}
		if (kick) {
			s.flags.get(check).clear();
			p.connection.disconnect(Component.literal(String.format(cfg.get().msgKick, check)));
		}
	}

	/** Пишет в лог и операторам онлайн. Вызывается и для нарушений при входе. */
	void report(MinecraftServer server, String name, String check, String detail) {
		LOG.warn("[античит] {} — {}: {}", name, check, detail);
		if (server == null || !cfg.get().notifyOps) return;
		Component msg = Component.literal("§c[античит]§r " + name + " — " + check + ": " + detail);
		server.execute(() -> {
			for (ServerPlayer op : server.getPlayerList().getPlayers())
				if (op.hasPermissions(2)) op.sendSystemMessage(msg);
		});
	}
}
