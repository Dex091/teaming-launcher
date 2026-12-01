package dev.teaming.guard;

import io.netty.buffer.Unpooled;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyFactory;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.networking.v1.ClientLoginNetworking;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayConnectionEvents;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayNetworking;
import net.fabricmc.loader.api.FabricLoader;
import net.fabricmc.loader.api.ModContainer;
import net.fabricmc.loader.api.metadata.ModOrigin;
import net.minecraft.network.FriendlyByteBuf;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Клиентская часть: на запрос сервера отвечает подписью ключом игрока (его выдаёт Teaming Launcher)
 * и списком всех загруженных jar-файлов модов с их SHA1.
 */
public final class GuardClient implements ClientModInitializer {
	private static final Logger LOG = LoggerFactory.getLogger("teaming-guard");

	@Override
	public void onInitializeClient() {
		Guard.registerPayloads();
		ClientPlayNetworking.registerGlobalReceiver(SkinPayload.TYPE, (payload, ctx) -> ctx.client().execute(() -> ClientSkins.apply(payload)));
		ClientPlayConnectionEvents.DISCONNECT.register((handler, client) -> client.execute(ClientSkins::clear));
		ClientLoginNetworking.registerGlobalReceiver(Guard.CHANNEL, (client, handler, buf, listeners) -> {
			byte[] nonce = buf.readByteArray(64);
			FriendlyByteBuf out = new FriendlyByteBuf(Unpooled.buffer());
			out.writeVarInt(Guard.PROTOCOL);
			out.writeUtf(System.getProperty("teaming.launcher", ""));
			String name = client.getUser().getName();
			byte[][] key = readKey();
			if (key == null) {
				out.writeByteArray(new byte[0]);
				out.writeByteArray(new byte[0]);
			} else {
				out.writeByteArray(key[1]);
				out.writeByteArray(sign(key[0], Guard.signedPayload(Guard.PROTOCOL, nonce, name)));
			}
			Map<String, String> jars = loadedJars();
			out.writeVarInt(jars.size());
			jars.forEach((file, sha) -> {
				out.writeUtf(Path.of(file).getFileName().toString()); // только имя файла, без пути с именем пользователя Windows
				out.writeUtf(sha);
			});
			// свой скин из лаунчера (-Dteaming.skin), сервер разошлёт его всем игрокам
			byte[] skin = readSkin();
			out.writeBoolean(skin != null);
			if (skin != null) {
				out.writeByteArray(skin);
				out.writeBoolean(Boolean.getBoolean("teaming.skinSlim"));
			}
			// плащ из редактора лаунчера (-Dteaming.cape): виден всем, красит и элитры
			byte[] cape = readFile("teaming.cape");
			out.writeBoolean(cape != null);
			if (cape != null) out.writeByteArray(cape);
			// прежний ключ этого компьютера (-Dteaming.prevKey): подтверждает серверу, что ник переезжает на новый ключ (пароль)
			byte[][] prev = readKey("teaming.prevKey");
			if (prev != null && key != null && !java.util.Arrays.equals(prev[1], key[1])) {
				out.writeBoolean(true);
				out.writeByteArray(prev[1]);
				out.writeByteArray(sign(prev[0], Guard.rebindPayload(Guard.PROTOCOL, nonce, name, key[1])));
			} else out.writeBoolean(false);
			// античит (протокол 5): следы инжекта здесь, ресурспаки — в потоке клиента
			List<String> flags = ClientScan.inject();
			return CompletableFuture.supplyAsync(() -> ClientScan.xray(client), client).exceptionally(e -> {
				LOG.warn("Teaming Guard: проверка ресурспаков не удалась", e);
				return List.of();
			}).thenApply(xray -> {
				flags.addAll(xray);
				LOG.info("Teaming Guard: находки античита: {}", flags);
				out.writeVarInt(flags.size());
				for (String f : flags) out.writeUtf(f.length() > 256 ? f.substring(0, 256) : f);
				return out;
			});
		});
	}

	private static byte[] readSkin() {
		return readFile("teaming.skin");
	}

	private static byte[] readFile(String prop) {
		String p = System.getProperty(prop);
		if (p == null || p.isBlank()) return null;
		try {
			byte[] b = Files.readAllBytes(Path.of(p));
			return b.length > 0 && b.length <= SkinPayload.MAX_PNG ? b : null;
		} catch (Exception e) {
			return null;
		}
	}

	/** [приватный PKCS8, публичный X509] из файла, путь к которому передал лаунчер (-Dteaming.key). */
	private static byte[][] readKey() {
		return readKey("teaming.key");
	}

	private static byte[][] readKey(String prop) {
		String p = System.getProperty(prop);
		if (p == null || p.isBlank()) return null;
		try {
			List<String> lines = Files.readAllLines(Path.of(p));
			return new byte[][] { Base64.getDecoder().decode(lines.get(0).trim()), Base64.getDecoder().decode(lines.get(1).trim()) };
		} catch (Exception e) {
			LOG.warn("Не удалось прочитать ключ Teaming: {}", e.toString());
			return null;
		}
	}

	private static byte[] sign(byte[] pkcs8, byte[] data) {
		try {
			PrivateKey key = KeyFactory.getInstance("Ed25519").generatePrivate(new PKCS8EncodedKeySpec(pkcs8));
			Signature s = Signature.getInstance("Ed25519");
			s.initSign(key);
			s.update(data);
			return s.sign();
		} catch (Exception e) {
			LOG.warn("Не удалось подписать вход: {}", e.toString());
			return new byte[0];
		}
	}

	/** Все jar-файлы, из которых загружены моды (кроме встроенных: minecraft, java, fabricloader). */
	private static Map<String, String> loadedJars() {
		Map<String, String> out = new LinkedHashMap<>();
		List<Path> paths = new ArrayList<>();
		for (ModContainer mod : FabricLoader.getInstance().getAllMods()) {
			if (mod.getContainingMod().isPresent()) continue; // вложенный мод — проверяется хешем внешнего jar
			if ("builtin".equals(mod.getMetadata().getType())) continue;
			String id = mod.getMetadata().getId();
			if (id.equals("fabricloader") || id.equals("minecraft") || id.equals("java")) continue; // сама игра и загрузчик
			ModOrigin origin = mod.getOrigin();
			if (origin.getKind() != ModOrigin.Kind.PATH) continue;
			paths.addAll(origin.getPaths());
		}
		// плюс всё, что лежит в папке mods (даже то, что Fabric не признал модом)
		Path modsDir = FabricLoader.getInstance().getGameDir().resolve("mods");
		try (var s = Files.list(modsDir)) {
			s.filter(f -> f.getFileName().toString().toLowerCase().endsWith(".jar")).forEach(paths::add);
		} catch (Exception ignored) {}
		for (Path p : paths) {
			try {
				Path abs = p.toAbsolutePath().normalize();
				if (!Files.isRegularFile(abs) || out.containsKey(abs.toString())) continue;
				out.put(abs.toString(), Guard.sha1(Files.readAllBytes(abs)));
			} catch (Exception ignored) {}
		}
		return out;
	}
}
