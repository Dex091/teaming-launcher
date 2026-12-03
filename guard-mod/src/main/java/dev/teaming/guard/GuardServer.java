package dev.teaming.guard;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.brigadier.arguments.StringArgumentType;
import io.netty.buffer.Unpooled;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.Collections;
import java.util.WeakHashMap;
import java.util.function.Consumer;
import net.minecraft.commands.Commands;
import net.minecraft.network.FriendlyByteBuf;
import net.minecraft.network.chat.Component;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.network.protocol.configuration.ServerConfigurationPacketListener;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.server.network.ConfigurationTask;
import net.minecraft.server.network.ServerCommonPacketListenerImpl;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.loading.FMLPaths;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.event.RegisterCommandsEvent;
import net.neoforged.neoforge.event.entity.player.PlayerEvent;
import net.neoforged.neoforge.network.PacketDistributor;
import net.neoforged.neoforge.network.configuration.ICustomConfigurationTask;
import net.neoforged.neoforge.network.event.RegisterConfigurationTasksEvent;
import net.neoforged.neoforge.network.handling.IPayloadContext;
import net.neoforged.neoforge.server.ServerLifecycleHooks;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Серверная часть: в configuration-фазе входа спрашивает клиента и пускает, только если
 *  1) ответил наш мод и вход подписан ключом из Teaming Launcher;
 *  2) ник привязан к этому ключу (первый вход — привязка);
 *  3) все jar-файлы модов игрока есть в сборке (pack.json из GitHub + allowedSha1).
 */
public final class GuardServer {
	private static final Logger LOG = LoggerFactory.getLogger("teaming-guard");
	private static final Gson GSON = new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create();
	private static final SecureRandom RANDOM = new SecureRandom();

	private final Path dir = FMLPaths.CONFIGDIR.get();
	private final Path configFile = dir.resolve("teaming-guard.json");
	private final Path playersFile = dir.resolve("teaming-guard-players.json");
	private final Path packCache = dir.resolve("teaming-guard-pack-cache.json");

	private static GuardServer instance;
	private static final ConfigurationTask.Type TASK = new ConfigurationTask.Type(Guard.CHANNEL);
	/** Ждём ответа: nonce и ник по соединению. Weak — оборванный вход не держит память. */
	private final Map<ServerConfigurationPacketListener, Pending> pending = Collections.synchronizedMap(new WeakHashMap<>());

	private record Pending(byte[] nonce, String name) {}
	private volatile Config config = new Config();
	private volatile Set<String> allowed = Set.of();
	private volatile String allowedFrom = "нет";
	private JsonObject players = new JsonObject();
	private final ScheduledExecutorService timer = Executors.newSingleThreadScheduledExecutor(r -> {
		Thread t = new Thread(r, "teaming-guard");
		t.setDaemon(true);
		return t;
	});

	static final class Config {
		String _readme = "packUrl — адрес pack.json модпака (raw.githubusercontent.com/<owner>/<repo>/main/modpack/pack.json). "
				+ "Можно вместо него положить pack.json рядом как config/teaming-pack.json. allowedSha1 — разрешённые сверх пака SHA1 jar-файлов.";
		String packUrl = "";
		List<String> allowedSha1 = new ArrayList<>();
		boolean requireLauncher = true;
		boolean bindNames = true;
		boolean checkMods = true;
		int refreshMinutes = 10;
		String msgNoLauncher = "Вход на сервер Teaming — только через Teaming Launcher.\nСкачай его и выбери «Наш модпак».";
		String msgBadKey = "Не удалось проверить вход. Перезапусти игру из Teaming Launcher.";
		String msgNameTaken = "Ник «%s» уже привязан к другому игроку.\nЕсли это твой ник — напиши администрации.";
		String msgNameTakenPassword = "Ник «%s» уже занят.\nЕсли это твой ник — введи пароль в лаунчере:\nНастройки → «Вход на сервер».";
		String msgExtraMods = "На сервере можно играть только со сборкой Teaming.\nЛишние моды: %s\nЗапусти игру из лаунчера — он уберёт их сам.";
		AntiCheat.Settings anticheat = new AntiCheat.Settings();
	}

	private final AntiCheat antiCheat = new AntiCheat(() -> config.anticheat);

	static void init(IEventBus modBus) {
		GuardServer g = instance = new GuardServer();
		g.reload();
		g.timer.scheduleAtFixedRate(g::refreshPack, g.config.refreshMinutes, Math.max(1, g.config.refreshMinutes), TimeUnit.MINUTES);
		modBus.addListener(RegisterConfigurationTasksEvent.class, e -> e.register(new Task(e.getListener())));
		g.registerSkins();
		g.antiCheat.register();
		NeoForge.EVENT_BUS.addListener(RegisterCommandsEvent.class, e -> g.commands(e.getDispatcher()));
	}

	/** Шаг входа: шлём nonce и ждём Answer. Клиент без нашего мода канала не знает. */
	private record Task(ServerConfigurationPacketListener listener) implements ICustomConfigurationTask {
		@Override
		public void run(Consumer<CustomPacketPayload> sender) {
			instance.start(listener, sender);
		}

		@Override
		public Type type() {
			return TASK;
		}
	}

	private void start(ServerConfigurationPacketListener listener, Consumer<CustomPacketPayload> sender) {
		String name = ((ServerCommonPacketListenerImpl) listener).getOwner().getName();
		if (!listener.hasChannel(Guard.Challenge.TYPE)) {
			if (!config.requireLauncher) {
				listener.finishCurrentTask(TASK);
				return;
			}
			LOG.info("{}: нет Teaming Guard на клиенте — не пускаю", name);
			listener.disconnect(Component.literal(config.msgNoLauncher));
			return;
		}
		byte[] nonce = new byte[32];
		RANDOM.nextBytes(nonce);
		pending.put(listener, new Pending(nonce, name));
		sender.accept(new Guard.Challenge(nonce));
	}

	static void onAnswer(Guard.Answer answer, IPayloadContext ctx) {
		GuardServer g = instance;
		if (g == null || !(ctx.listener() instanceof ServerConfigurationPacketListener l)) return; // одиночная игра
		Pending p = g.pending.remove(l);
		if (p == null) return;
		String reason = g.check(ServerLifecycleHooks.getCurrentServer(), p.name(), new FriendlyByteBuf(Unpooled.wrappedBuffer(answer.data())), p.nonce());
		if (reason != null) ctx.disconnect(Component.literal(reason));
		else ctx.finishCurrentTask(TASK);
	}

	private void commands(com.mojang.brigadier.CommandDispatcher<net.minecraft.commands.CommandSourceStack> dispatcher) {
		dispatcher.register(Commands.literal("teamingguard")
				.requires(src -> src.hasPermission(Commands.LEVEL_ADMINS))
				.then(Commands.literal("reload").executes(c -> {
					reload();
					c.getSource().sendSuccess(() -> Component.literal("Teaming Guard: настройки перечитаны, разрешено файлов: " + allowed.size() + " (" + allowedFrom + ")"), true);
					return 1;
				}))
				.then(Commands.literal("orecheck").executes(c -> {
					var src = c.getSource();
					int[] r = OreHider.check(src.getLevel(), net.minecraft.core.BlockPos.containing(src.getPosition()));
					src.sendSuccess(() -> Component.literal("Анти-X-ray " + (!OreHider.enabled ? "выключен" : OreHider.fake ? "включён, ложная руда" : "включён") + ":чанков " + r[0] + ", руды в мире " + r[1] + ", уходит игрокам " + r[2]), false);
					return 1;
				}))
				.then(Commands.literal("unbind").then(Commands.argument("name", StringArgumentType.word()).executes(c -> {
					String name = StringArgumentType.getString(c, "name").toLowerCase(Locale.ROOT);
					boolean had;
					synchronized (this) {
						had = players.remove(name) != null;
						savePlayers();
					}
					c.getSource().sendSuccess(() -> Component.literal(had ? "Ник " + name + " отвязан — следующий вход привяжет его заново" : "Ник " + name + " не был привязан"), true);
					return 1;
				}))));
	}

	/* ─────────── скины ─────────── */

	record Skin(boolean slim, byte[] png, byte[] cape) {}

	private final Map<String, Skin> pendingSkins = new ConcurrentHashMap<>(); // по нику, до входа в мир
	private final Map<java.util.UUID, Skin> skins = new ConcurrentHashMap<>(); // игроки онлайн

	/** Только настоящий PNG нужного размера — ничего лишнего другим игрокам не пересылаем.
	 *  w/h = 0 — плащ: пропорция 2:1 (64×32, HD до 512×256) или старый 22×17. */
	private static boolean validImage(byte[] png, int w, int h) {
		try {
			if (png.length < 8 || png[0] != (byte) 0x89 || png[1] != 'P' || png[2] != 'N' || png[3] != 'G') return false;
			var img = javax.imageio.ImageIO.read(new java.io.ByteArrayInputStream(png));
			if (img == null) return false;
			if (w > 0) return img.getWidth() == w && img.getHeight() == h;
			return (img.getWidth() == img.getHeight() * 2 && img.getWidth() >= 64 && img.getWidth() <= 512) || (img.getWidth() == 22 && img.getHeight() == 17);
		} catch (Exception e) {
			return false;
		}
	}

	private static boolean canSend(ServerPlayer p) {
		return p.connection.hasChannel(SkinPayload.TYPE);
	}

	private void registerSkins() {
		NeoForge.EVENT_BUS.addListener(PlayerEvent.PlayerLoggedInEvent.class, e -> {
			if (!(e.getEntity() instanceof ServerPlayer player)) return;
			var server = player.getServer();
			Skin mine = pendingSkins.remove(player.getGameProfile().getName().toLowerCase(Locale.ROOT));
			// новичку — скины всех, кто уже онлайн
			if (canSend(player)) skins.forEach((id, s) -> PacketDistributor.sendToPlayer(player, new SkinPayload(id, s.slim(), s.png(), s.cape())));
			if (mine == null) return;
			skins.put(player.getUUID(), mine);
			SkinPayload p = new SkinPayload(player.getUUID(), mine.slim(), mine.png(), mine.cape());
			java.util.Set<ServerPlayer> to = new java.util.LinkedHashSet<>(server.getPlayerList().getPlayers());
			to.add(player);
			int n = 0;
			for (var other : to) if (canSend(other)) {
				PacketDistributor.sendToPlayer(other, p);
				n++;
			}
			LOG.info("{}: скин разослан игрокам: {}", player.getGameProfile().getName(), n);
		});
		NeoForge.EVENT_BUS.addListener(PlayerEvent.PlayerLoggedOutEvent.class, e -> {
			if (!(e.getEntity() instanceof ServerPlayer player) || skins.remove(player.getUUID()) == null) return;
			SkinPayload p = new SkinPayload(player.getUUID(), false, new byte[0], new byte[0]);
			for (var other : player.getServer().getPlayerList().getPlayers())
				if (other != player && canSend(other)) PacketDistributor.sendToPlayer(other, p);
		});
	}

	/** null — пускаем, иначе текст причины отказа. */
	private String check(net.minecraft.server.MinecraftServer server, String name, FriendlyByteBuf buf, byte[] nonce) {
		Config cfg = config;
		try {
			int protocol = buf.readVarInt();
			String launcher = buf.readUtf(64);
			byte[] pub = buf.readByteArray(512);
			byte[] sig = buf.readByteArray(512);
			int n = buf.readVarInt();
			List<String[]> jars = new ArrayList<>();
			for (int i = 0; i < Math.min(n, 4096); i++) jars.add(new String[] { buf.readUtf(512), buf.readUtf(64) });
			byte[] skinPng = new byte[0];
			boolean slim = false;
			if (protocol >= 2 && buf.readBoolean()) {
				byte[] png = buf.readByteArray(SkinPayload.MAX_PNG);
				slim = buf.readBoolean();
				if (validImage(png, 64, 64)) skinPng = png;
			}
			byte[] capePng = new byte[0];
			if (protocol >= 3 && buf.readBoolean()) {
				byte[] png = buf.readByteArray(SkinPayload.MAX_PNG);
				if (validImage(png, 0, 0)) capePng = png;
			}
			Skin skin = skinPng.length > 0 || capePng.length > 0 ? new Skin(slim, skinPng, capePng) : null;
			// подтверждение смены ключа: подпись прежним ключом (игрок включил вход по паролю)
			byte[] prevPub = new byte[0];
			byte[] prevSig = new byte[0];
			if (protocol >= 4 && buf.readBoolean()) {
				prevPub = buf.readByteArray(512);
				prevSig = buf.readByteArray(512);
			}
			List<String> found = new ArrayList<>();
			if (protocol >= 5) for (int i = 0, k = buf.readVarInt(); i < Math.min(k, 64); i++) found.add(buf.readUtf(256));

			if (cfg.requireLauncher && (protocol < Guard.MIN_PROTOCOL || protocol > Guard.PROTOCOL || launcher.isEmpty() || pub.length == 0)) {
				LOG.info("{}: вход не из лаунчера (protocol={}, launcher='{}')", name, protocol, launcher);
				return cfg.msgNoLauncher;
			}
			if (pub.length > 0 && !verify(pub, sig, Guard.signedPayload(protocol, nonce, name))) {
				LOG.info("{}: подпись не сошлась", name);
				return cfg.msgBadKey;
			}
			if (cfg.bindNames && pub.length > 0) {
				String key = name.toLowerCase(Locale.ROOT);
				String pubB64 = Base64.getEncoder().encodeToString(pub);
				synchronized (this) {
					JsonElement bound = players.get(key);
					if (bound == null) {
						JsonObject o = new JsonObject();
						o.addProperty("key", pubB64);
						o.addProperty("bound", Instant.now().toString());
						players.add(key, o);
						savePlayers();
						LOG.info("{}: ник привязан к ключу лаунчера", name);
					} else if (!pubB64.equals(bound.getAsJsonObject().get("key").getAsString())) {
						String boundKey = bound.getAsJsonObject().get("key").getAsString();
						boolean confirmed = prevPub.length > 0 && boundKey.equals(Base64.getEncoder().encodeToString(prevPub))
								&& verify(prevPub, prevSig, Guard.rebindPayload(protocol, nonce, name, pub));
						if (!confirmed) {
							LOG.info("{}: ник привязан к другому ключу — не пускаю", name);
							return String.format(protocol >= 4 ? cfg.msgNameTakenPassword : cfg.msgNameTaken, name);
						}
						// прежний владелец ника сам подтвердил переезд на новый ключ — перепривязываем
						JsonObject o = new JsonObject();
						o.addProperty("key", pubB64);
						o.addProperty("bound", Instant.now().toString());
						o.addProperty("previous", boundKey);
						players.add(key, o);
						savePlayers();
						LOG.info("{}: ник перепривязан к новому ключу (подтверждено прежним ключом)", name);
					}
				}
			}
			if (cfg.checkMods) {
				Set<String> ok = allowed;
				if (ok.isEmpty()) {
					LOG.warn("Список модов сборки пуст (packUrl не задан и нет config/teaming-pack.json) — моды не проверяю");
				} else {
					List<String> extra = new ArrayList<>();
					for (String[] j : jars) if (!ok.contains(j[1].toLowerCase(Locale.ROOT))) extra.add(j[0]);
					if (!extra.isEmpty()) {
						LOG.info("{}: лишние моды {}", name, extra);
						String list = String.join(", ", extra.subList(0, Math.min(extra.size(), 8))) + (extra.size() > 8 ? " и ещё " + (extra.size() - 8) : "");
						return String.format(cfg.msgExtraMods, list);
					}
				}
			}
			String cheat = clientFindings(server, name, found);
			if (cheat != null) return cheat;
			LOG.info("{}: проверка пройдена (лаунчер {}, модов {}{})", name, launcher, jars.size(), skin == null ? "" : skin.cape().length > 0 ? (skin.png().length > 0 ? ", свой скин и плащ" : ", свой плащ") : ", свой скин");
			if (skin != null) pendingSkins.put(name.toLowerCase(Locale.ROOT), skin);
			else pendingSkins.remove(name.toLowerCase(Locale.ROOT));
			return null;
		} catch (Exception e) {
			LOG.info("{}: битый ответ Teaming Guard: {}", name, e.toString());
			return cfg.msgBadKey;
		}
	}

	/** Находки клиентской разведки античита. null — пускаем. */
	private String clientFindings(net.minecraft.server.MinecraftServer server, String name, List<String> found) {
		AntiCheat.Settings c = config.anticheat;
		Set<String> ok = allowed;
		List<String> inject = new ArrayList<>();
		List<String> xray = new ArrayList<>();
		for (String f : found) {
			if (f.startsWith("inject:")) inject.add(f.substring(7));
			else if (f.startsWith("xray:")) xray.add(f.substring(5));
			else if (f.startsWith("shader:") && !ok.isEmpty()) { // шейдеры из паков сборки законны — узнаём их по SHA1 из pack.json
				int bar = f.lastIndexOf('|');
				if (bar > 7 && !ok.contains(f.substring(bar + 1))) xray.add("шейдеры в чужом паке " + f.substring(7, bar));
			}
		}
		if (!inject.isEmpty() && AntiCheat.on(c.clientInject)) {
			antiCheat.report(server, name, "inject", String.join(", ", inject));
			if ("kick".equals(c.clientInject)) return String.format(c.msgInject, inject.get(0));
		}
		if (!xray.isEmpty() && AntiCheat.on(c.clientXray)) {
			antiCheat.report(server, name, "xray-pack", String.join(", ", xray));
			if ("kick".equals(c.clientXray)) return String.format(c.msgXray, xray.get(0));
		}
		return null;
	}

	private static boolean verify(byte[] pub, byte[] sig, byte[] data) {
		try {
			PublicKey key = KeyFactory.getInstance("Ed25519").generatePublic(new X509EncodedKeySpec(pub));
			Signature s = Signature.getInstance("Ed25519");
			s.initVerify(key);
			s.update(data);
			return s.verify(sig);
		} catch (Exception e) {
			return false;
		}
	}

	/* ─────────── настройки и списки ─────────── */

	private synchronized void reload() {
		try {
			Files.createDirectories(dir);
			if (Files.exists(configFile)) config = GSON.fromJson(Files.readString(configFile), Config.class);
			OreHider.enabled = config.anticheat.hideOres;
			OreHider.fake = config.anticheat.fakeOres;
			Files.writeString(configFile, GSON.toJson(config)); // дописывает новые поля со значениями по умолчанию
		} catch (Exception e) {
			LOG.error("Не читается {}: {}", configFile, e.toString());
		}
		try {
			players = Files.exists(playersFile) ? JsonParser.parseString(Files.readString(playersFile)).getAsJsonObject() : new JsonObject();
		} catch (Exception e) {
			LOG.error("Не читается {}: {}", playersFile, e.toString());
		}
		refreshPack();
	}

	private void savePlayers() {
		try {
			Files.writeString(playersFile, GSON.toJson(players));
		} catch (Exception e) {
			LOG.error("Не записать {}: {}", playersFile, e.toString());
		}
	}

	private static final java.util.regex.Pattern RAW = java.util.regex.Pattern.compile("^https://raw\\.githubusercontent\\.com/([^/]+)/([^/]+)/([^/]+)/(.+)$");

	/**
	 * raw.githubusercontent.com по адресу ветки несколько минут отдаёт старую копию файла (кеш CDN).
	 * Поэтому узнаём у GitHub номер последнего коммита ветки и берём файл ровно из него — такой адрес всегда свежий.
	 * Если GitHub API недоступен — остаётся исходный адрес.
	 */
	private static String freshUrl(HttpClient http, String packUrl) {
		var m = RAW.matcher(packUrl);
		if (!m.matches() || m.group(3).matches("[0-9a-f]{40}")) return packUrl;
		try {
			HttpResponse<String> r = http.send(HttpRequest.newBuilder(URI.create("https://api.github.com/repos/" + m.group(1) + "/" + m.group(2) + "/commits/" + m.group(3)))
					.timeout(Duration.ofSeconds(10)).header("User-Agent", "teaming-guard").header("Accept", "application/vnd.github+json").build(),
					HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
			if (r.statusCode() != 200) return packUrl;
			String sha = JsonParser.parseString(r.body()).getAsJsonObject().get("sha").getAsString();
			return "https://raw.githubusercontent.com/" + m.group(1) + "/" + m.group(2) + "/" + sha + "/" + m.group(4);
		} catch (Exception e) {
			return packUrl;
		}
	}

	/** Обновляет список разрешённых SHA1: pack.json из GitHub → кеш → config/teaming-pack.json. */
	private void refreshPack() {
		Config cfg = config;
		String json = null;
		String from = null;
		if (!cfg.packUrl.isBlank()) {
			try {
				HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).followRedirects(HttpClient.Redirect.NORMAL).build();
				String url = freshUrl(http, cfg.packUrl);
				HttpResponse<String> r = http.send(HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(20))
						.header("User-Agent", "teaming-guard").header("Cache-Control", "no-cache").build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
				if (r.statusCode() == 200) {
					json = r.body();
					from = url;
					Files.writeString(packCache, json);
				} else LOG.warn("pack.json: HTTP {}", r.statusCode());
			} catch (Exception e) {
				LOG.warn("pack.json не скачался: {}", e.toString());
			}
			if (json == null && Files.exists(packCache)) {
				try {
					json = Files.readString(packCache);
					from = "кеш " + packCache.getFileName();
				} catch (Exception ignored) {}
			}
		}
		Path local = dir.resolve("teaming-pack.json");
		if (json == null && Files.exists(local)) {
			try {
				json = Files.readString(local);
				from = local.toString();
			} catch (Exception ignored) {}
		}
		Set<String> set = new HashSet<>();
		for (String s : cfg.allowedSha1) set.add(s.toLowerCase(Locale.ROOT));
		if (json != null) {
			try {
				JsonArray files = JsonParser.parseString(json).getAsJsonObject().getAsJsonArray("files");
				for (JsonElement f : files) {
					JsonObject o = f.getAsJsonObject();
					String path = o.get("path").getAsString().toLowerCase(Locale.ROOT);
					if (path.endsWith(".jar") || path.startsWith("resourcepacks/") && path.endsWith(".zip")) set.add(o.get("sha1").getAsString().toLowerCase(Locale.ROOT));
				}
			} catch (Exception e) {
				LOG.error("pack.json битый: {}", e.toString());
			}
		}
		if (!set.equals(allowed)) LOG.info("Teaming Guard: разрешено файлов (jar и ресурспаки) {} ({})", set.size(), from == null ? "только allowedSha1" : from);
		allowed = Set.copyOf(set);
		allowedFrom = from == null ? "только allowedSha1" : from;
	}
}
