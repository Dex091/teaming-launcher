package dev.teaming.guard;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import net.minecraft.resources.Identifier;

/** Общее для клиента и сервера: канал и формат подписи. */
public final class Guard {
	public static final Identifier CHANNEL = Identifier.fromNamespaceAndPath("teaming", "guard");
	public static final int PROTOCOL = 5; // 2: + скин игрока; 3: + плащ; 4: + подтверждение смены ключа (вход по паролю); 5: + находки античита
	public static final int MIN_PROTOCOL = 2; // старые клиенты (2) ещё пускаем, пока у всех не обновится пак

	private Guard() {}

	private static boolean payloadsRegistered;

	/** Тип пакета со скином регистрируется и на клиенте, и на сервере. */
	public static synchronized void registerPayloads() {
		if (payloadsRegistered) return;
		payloadsRegistered = true;
		net.fabricmc.fabric.api.networking.v1.PayloadTypeRegistry.clientboundPlay().register(SkinPayload.TYPE, SkinPayload.CODEC);
	}

	/** Что подписывает клиент: протокол, одноразовый nonce сервера и ник (в нижнем регистре). */
	public static byte[] signedPayload(int protocol, byte[] nonce, String name) {
		String s = "teaming-guard|" + protocol + "|" + HexFormat.of().formatHex(nonce) + "|" + name.toLowerCase(java.util.Locale.ROOT);
		return s.getBytes(StandardCharsets.UTF_8);
	}

	/** Что подписывает ПРЕЖНИЙ ключ, разрешая привязать ник к новому: тот же nonce + отпечаток нового ключа. */
	public static byte[] rebindPayload(int protocol, byte[] nonce, String name, byte[] newPub) {
		String s = "teaming-guard-rebind|" + protocol + "|" + HexFormat.of().formatHex(nonce) + "|" + name.toLowerCase(java.util.Locale.ROOT) + "|" + sha1(newPub);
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
