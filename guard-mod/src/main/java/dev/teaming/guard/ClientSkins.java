package dev.teaming.guard;

import com.mojang.blaze3d.platform.NativeImage;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.core.ClientAsset;
import net.minecraft.resources.Identifier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Скины игроков, присланные сервером Teaming. Читается из PlayerInfoMixin. */
public final class ClientSkins {
	private static final Logger LOG = LoggerFactory.getLogger("teaming-guard");
	public record Entry(ClientAsset.Texture texture, boolean slim) {}

	private static final Map<UUID, Entry> SKINS = new ConcurrentHashMap<>();

	private ClientSkins() {}

	public static Entry get(UUID id) {
		return id == null ? null : SKINS.get(id);
	}

	/** Вызывать в потоке клиента. */
	public static void apply(SkinPayload p) {
		Minecraft mc = Minecraft.getInstance();
		Identifier id = Identifier.fromNamespaceAndPath("teaming", "skins/" + p.uuid());
		if (p.png().length == 0) {
			SKINS.remove(p.uuid());
			mc.getTextureManager().release(id);
			return;
		}
		try {
			NativeImage img = NativeImage.read(p.png());
			if (img.getWidth() != 64 || img.getHeight() != 64) {
				img.close();
				return;
			}
			mc.getTextureManager().register(id, new DynamicTexture(() -> "teaming skin " + p.uuid(), img));
			SKINS.put(p.uuid(), new Entry(new ClientAsset.ResourceTexture(id, id), p.slim()));
			LOG.info("Скин игрока {} получен ({} байт, {})", p.uuid(), p.png().length, p.slim() ? "тонкие руки" : "классика");
		} catch (Exception e) {
			LOG.warn("Скин {} не прочитался: {}", p.uuid(), e.toString());
		}
	}

	public static void clear() {
		Minecraft mc = Minecraft.getInstance();
		for (UUID u : SKINS.keySet()) mc.getTextureManager().release(Identifier.fromNamespaceAndPath("teaming", "skins/" + u));
		SKINS.clear();
	}
}
