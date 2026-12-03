package dev.teaming.guard;

import java.util.UUID;
import net.minecraft.network.RegistryFriendlyByteBuf;
import net.minecraft.network.codec.StreamCodec;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.resources.ResourceLocation;

/** Сервер → клиент: скин и плащ игрока uuid (пустые — убрать). */
public record SkinPayload(UUID uuid, boolean slim, byte[] png, byte[] cape) implements CustomPacketPayload {
	public static final int MAX_PNG = 384 * 1024; // HD-плащ 512×256 с фото — до ~300 КБ; скин + плащ укладываются в пакет 1 МБ
	public static final Type<SkinPayload> TYPE = new Type<>(ResourceLocation.fromNamespaceAndPath("teaming", "skin"));
	public static final StreamCodec<RegistryFriendlyByteBuf, SkinPayload> CODEC = CustomPacketPayload.codec(SkinPayload::write, SkinPayload::read);

	private static SkinPayload read(RegistryFriendlyByteBuf buf) {
		return new SkinPayload(buf.readUUID(), buf.readBoolean(), buf.readByteArray(MAX_PNG), buf.readByteArray(MAX_PNG));
	}

	private void write(RegistryFriendlyByteBuf buf) {
		buf.writeUUID(uuid);
		buf.writeBoolean(slim);
		buf.writeByteArray(png);
		buf.writeByteArray(cape);
	}

	@Override
	public Type<? extends CustomPacketPayload> type() {
		return TYPE;
	}
}
