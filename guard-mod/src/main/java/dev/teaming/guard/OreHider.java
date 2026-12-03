package dev.teaming.guard;

import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.tags.BlockTags;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.chunk.LevelChunk;
import net.minecraft.world.level.chunk.LevelChunkSection;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.BlockState;

/**
 * Серверный анти-X-ray: руда, которую не видно ни с одной стороны, уходит игрокам как камень.
 * X-ray моду и ресурспаку показывать нечего — настоящей руды в пакете нет.
 * Стоит рядом с рудой появиться воздуху/воде/стеклу — сервер досылает её настоящий блок.
 */
public final class OreHider {
	private OreHider() {}

	/** Включает GuardServer из конфига; в одиночной игре миксины не грузятся вовсе. */
	public static volatile boolean enabled;
	/** Режим 2 как в Paper: закрытая порода ниже FAKE_MAX_Y уходит случайной рудой — X-ray видит сплошную кашу. */
	public static volatile boolean fake;
	static final int FAKE_MAX_Y = 64; // выше руды мало, а камня много — не тратим время сервера

	private static final BlockState[] FAKE_STONE = states(Blocks.COAL_ORE, Blocks.IRON_ORE, Blocks.COPPER_ORE, Blocks.GOLD_ORE, Blocks.REDSTONE_ORE, Blocks.LAPIS_ORE, Blocks.DIAMOND_ORE, Blocks.EMERALD_ORE);
	private static final BlockState[] FAKE_DEEP = states(Blocks.DEEPSLATE_COAL_ORE, Blocks.DEEPSLATE_IRON_ORE, Blocks.DEEPSLATE_COPPER_ORE, Blocks.DEEPSLATE_GOLD_ORE, Blocks.DEEPSLATE_REDSTONE_ORE, Blocks.DEEPSLATE_LAPIS_ORE, Blocks.DEEPSLATE_DIAMOND_ORE, Blocks.DEEPSLATE_EMERALD_ORE);
	private static final BlockState[] FAKE_NETHER = states(Blocks.NETHER_QUARTZ_ORE, Blocks.NETHER_GOLD_ORE, Blocks.ANCIENT_DEBRIS);

	private static BlockState[] states(net.minecraft.world.level.block.Block... b) {
		BlockState[] s = new BlockState[b.length];
		for (int i = 0; i < b.length; i++) s[i] = b[i].defaultBlockState();
		return s;
	}

	static boolean hidden(BlockState s) {
		return s.is(net.neoforged.neoforge.common.Tags.Blocks.ORES) || s.is(Blocks.ANCIENT_DEBRIS) || s.is(Blocks.NETHER_QUARTZ_ORE) || s.is(Blocks.NETHER_GOLD_ORE);
	}

	/** Порода, на месте которой рисуем ложную руду. */
	static boolean replaceable(BlockState s) {
		return s.is(BlockTags.BASE_STONE_OVERWORLD) || s.is(BlockTags.BASE_STONE_NETHER);
	}

	/** Одна и та же точка — всегда одна и та же ложная руда: при повторной отправке чанка ничего не мигает. */
	static BlockState fakeAt(BlockState[] pool, int x, int y, int z) {
		long h = x * 0x9E3779B97F4A7C15L ^ y * 0xC2B2AE3D27D4EB4FL ^ z * 0x165667B19E3779F9L;
		h ^= h >>> 31;
		return pool[(int) Math.floorMod(h * 0xBF58476D1CE4E5B9L >>> 17, (long) pool.length)];
	}

	/** Секции для пакета чанка: закрытая руда — камнем, а в режиме fake закрытая порода — ложной рудой. */
	public static LevelChunkSection[] sections(LevelChunk chunk, LevelChunkSection[] real) {
		if (!enabled || !(chunk.getLevel() instanceof ServerLevel level)) return real;
		// пакет зовёт нас дважды подряд (размер, потом данные) — второй раз отдаём готовое и забываем
		Object[] last = LAST.get();
		LAST.remove();
		if (last != null && last[0] == chunk && last[1] == real) return (LevelChunkSection[]) last[2];
		LevelChunkSection[] out = build(level, chunk, real);
		LAST.set(new Object[] { chunk, real, out });
		return out;
	}

	private static final ThreadLocal<Object[]> LAST = new ThreadLocal<>();

	// shortcut: считается в потоке отправки чанков (главный поток сервера), около 8 секций на чанк; при лагах на входе — выносить в фон, как Paper
	private static LevelChunkSection[] build(ServerLevel level, LevelChunk chunk, LevelChunkSection[] real) {
		var dim = level.dimension();
		BlockState fill = dim == Level.NETHER ? Blocks.NETHERRACK.defaultBlockState() : dim == Level.END ? Blocks.END_STONE.defaultBlockState() : null;
		boolean fakeHere = fake && dim != Level.END;
		int bx = chunk.getPos().getMinBlockX(), bz = chunk.getPos().getMinBlockZ(), minY = chunk.getMinBuildHeight();
		BlockPos.MutableBlockPos p = new BlockPos.MutableBlockPos();
		LevelChunkSection[] out = real;
		for (int i = 0; i < real.length; i++) {
			LevelChunkSection s = real[i];
			int by = minY + i * 16;
			boolean fakeSec = fakeHere && by < FAKE_MAX_Y;
			if (s.hasOnlyAir() || !s.maybeHas(fakeSec ? st -> hidden(st) || replaceable(st) : OreHider::hidden)) continue; // быстрый пропуск по палитре
			LevelChunkSection copy = null;
			for (int y = 0; y < 16; y++)
				for (int z = 0; z < 16; z++)
					for (int x = 0; x < 16; x++) {
						BlockState st = s.getBlockState(x, y, z);
						if (!hidden(st) && !(fakeSec && replaceable(st))) continue;
						int wx = bx + x, wy = by + y, wz = bz + z;
						if (exposed(level, chunk, wx, wy, wz, p)) continue;
						BlockState to = fakeSec ? fakeAt(fill != null ? FAKE_NETHER : wy < 0 ? FAKE_DEEP : FAKE_STONE, wx, wy, wz)
								: fill != null ? fill : wy < 0 ? Blocks.DEEPSLATE.defaultBlockState() : Blocks.STONE.defaultBlockState();
						if (copy == null) {
							if (out == real) out = real.clone();
							out[i] = copy = new LevelChunkSection(s.getStates().copy(), s.getBiomes());
						}
						copy.setBlockState(x, y, z, to, false);
					}
		}
		return out;
	}

	/** Видна ли руда хоть с одной стороны. Соседний чанк не загружен — считаем видной, чтобы не спрятать руду в пещере на границе. */
	static boolean exposed(ServerLevel level, LevelChunk chunk, int x, int y, int z, BlockPos.MutableBlockPos p) {
		for (Direction d : Direction.values()) {
			int nx = x + d.getStepX(), ny = y + d.getStepY(), nz = z + d.getStepZ();
			if (ny < level.getMinBuildHeight()) continue; // под низом мира смотреть неоткуда
			if (ny >= level.getMaxBuildHeight()) return true;
			LevelChunk c = (nx >> 4) == chunk.getPos().x && (nz >> 4) == chunk.getPos().z ? chunk : level.getChunkSource().getChunkNow(nx >> 4, nz >> 4);
			if (c == null || !c.getBlockState(p.set(nx, ny, nz)).isSolidRender(level, p)) return true;
		}
		return false;
	}

	/** Для /teamingguard orecheck: {чанков, руды в мире, руды в пакетах} в радиусе 2 чанков от pos. */
	static int[] check(ServerLevel level, BlockPos pos) {
		int[] r = new int[3];
		for (int dx = -2; dx <= 2; dx++)
			for (int dz = -2; dz <= 2; dz++) {
				LevelChunk c = level.getChunkSource().getChunkNow((pos.getX() >> 4) + dx, (pos.getZ() >> 4) + dz);
				if (c == null) continue;
				r[0]++;
				for (LevelChunkSection s : c.getSections()) r[1] += count(s);
				var buf = new net.minecraft.network.protocol.game.ClientboundLevelChunkPacketData(c).getReadBuffer();
				for (int i = 0; i < c.getSections().length; i++) {
					LevelChunkSection s = new LevelChunkSection(level.registryAccess().registryOrThrow(net.minecraft.core.registries.Registries.BIOME));
					s.read(buf); // ровно то, что прочитает клиент
					r[2] += count(s);
				}
			}
		return r;
	}

	private static int count(LevelChunkSection s) {
		if (s.hasOnlyAir() || !s.maybeHas(OreHider::hidden)) return 0;
		int n = 0;
		for (int y = 0; y < 16; y++) for (int z = 0; z < 16; z++) for (int x = 0; x < 16; x++) if (hidden(s.getBlockState(x, y, z))) n++;
		return n;
	}

	/** Блок в pos стал прозрачным — соседи больше не закрыты: шлём игрокам их настоящий вид (руду и подменённую породу). */
	public static void reveal(ServerLevel level, BlockPos pos) {
		BlockPos.MutableBlockPos p = new BlockPos.MutableBlockPos();
		for (Direction d : Direction.values()) {
			p.setWithOffset(pos, d);
			LevelChunk c = level.getChunkSource().getChunkNow(p.getX() >> 4, p.getZ() >> 4);
			BlockState st = c == null ? null : c.getBlockState(p);
			if (st != null && (hidden(st) || fake && replaceable(st))) level.getChunkSource().blockChanged(p.immutable());
		}
	}
}
