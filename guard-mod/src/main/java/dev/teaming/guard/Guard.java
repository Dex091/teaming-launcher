package dev.teaming.guard;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import net.minecraft.network.FriendlyByteBuf;
import net.minecraft.network.codec.StreamCodec;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.resources.ResourceLocation;
import net.neoforged.api.distmarker.Dist;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.network.event.RegisterPayloadHandlersEvent;

/** Общее для клиента и сервера: пакеты и формат подписи. */
@Mod("teaming_guard")
public final class Guard {
	public static final ResourceLocation CHANNEL = ResourceLocation.fromNamespaceAndPath("teaming", "guard");
	public static final int PROTOCOL = 6; // 6: NeoForge 1.21.1 — проверка в configuration-фазе (2..5 были на Fabric)
	public static final int MIN_PROTOCOL = 6;

	/** Сервер → клиент: одноразовый nonce, который клиент подписывает ключом из лаунчера. */
	public record Challenge(byte[] nonce) implements CustomPacketPayload {
		public static final Type<Challenge> TYPE = new Type<>(CHANNEL);
		static final StreamCodec<FriendlyByteBuf, Challenge> CODEC = StreamCodec.of((b, p) -> b.writeByteArray(p.nonce), b -> new Challenge(b.readByteArray(64)));

		@Override
		public Type<Challenge> type() {
			return TYPE;
		}
	}

	/** Клиент → сервер: ответ в прежнем формате (подпись, моды, скин, плащ, находки античита) — сырые байты. */
	public record Answer(byte[] data) implements CustomPacketPayload {
		public static final Type<Answer> TYPE = new Type<>(ResourceLocation.fromNamespaceAndPath("teaming", "guard_answer"));
		static final StreamCodec<FriendlyByteBuf, Answer> CODEC = StreamCodec.of((b, p) -> b.writeByteArray(p.data), b -> new Answer(b.readByteArray(1 << 20)));

		@Override
		public Type<Answer> type() {
			return TYPE;
		}
	}

	public Guard(IEventBus bus, Dist dist) {
		// optional: клиента без мода не рвёт сам NeoForge — его встречает GuardServer понятным текстом
		bus.addListener(RegisterPayloadHandlersEvent.class, e -> e.registrar("1").optional()
				.configurationToClient(Challenge.TYPE, Challenge.CODEC, (p, ctx) -> GuardClient.onChallenge(p, ctx))
				.configurationToServer(Answer.TYPE, Answer.CODEC, (p, ctx) -> GuardServer.onAnswer(p, ctx))
				.playToClient(SkinPayload.TYPE, SkinPayload.CODEC, (p, ctx) -> ClientSkins.apply(p)));
		if (dist.isDedicatedServer()) GuardServer.init(bus);
		else GuardClient.init();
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
