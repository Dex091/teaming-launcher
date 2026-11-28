package dev.teaming.guard;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import net.minecraft.resources.Identifier;

/** Общее для клиента и сервера: канал и формат подписи. */
public final class Guard {
	public static final Identifier CHANNEL = Identifier.fromNamespaceAndPath("teaming", "guard");
	public static final int PROTOCOL = 2; // 2: в ответе при входе ещё и скин игрока

	private Guard() {}

	private static boolean payloadsRegistered;

	/** Тип пакета со скином регистрируется и на клиенте, и на сервере. */
	public static synchronized void registerPayloads() {
		if (payloadsRegistered) return;
		payloadsRegistered = true;
		net.fabricmc.fabric.api.networking.v1.PayloadTypeRegistry.clientboundPlay().register(SkinPayload.TYPE, SkinPayload.CODEC);
	}

	/** Что подписывает клиент: протокол, одноразовый nonce сервера и ник (в нижнем регистре). */
	public static byte[] signedPayload(byte[] nonce, String name) {
		String s = "teaming-guard|" + PROTOCOL + "|" + HexFormat.of().formatHex(nonce) + "|" + name.toLowerCase(java.util.Locale.ROOT);
		return s.getBytes(StandardCharsets.UTF_8);
	}

	public static String sha1(byte[] data) {
		try {
			return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-1").digest(data));
		} catch (Exception e) {
			throw new IllegalStateException(e);
		}
	}
}
