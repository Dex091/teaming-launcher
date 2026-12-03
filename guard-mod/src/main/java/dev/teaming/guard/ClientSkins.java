package dev.teaming.guard;

import com.mojang.blaze3d.platform.NativeImage;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.ResourceLocation;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Скины игроков, присланные сервером Teaming. Читается из PlayerInfoMixin. */
public final class ClientSkins {
	private static final Logger LOG = LoggerFactory.getLogger("teaming-guard");
	/** body/cape — null, если сервер прислал только одно из двух. */
	public record Entry(ResourceLocation texture, ResourceLocation cape, boolean slim) {}

	private static final Map<UUID, Entry> SKINS = new ConcurrentHashMap<>();

	private ClientSkins() {}

	public static Entry get(UUID id) {
		return id == null ? null : SKINS.get(id);
	}

	/** Вызывать в потоке клиента. */
	public static void apply(SkinPayload p) {
		Minecraft mc = Minecraft.getInstance();
		ResourceLocation id = ResourceLocation.fromNamespaceAndPath("teaming", "skins/" + p.uuid());
		ResourceLocation capeId = ResourceLocation.fromNamespaceAndPath("teaming", "capes/" + p.uuid());
		if (p.png().length == 0 && p.cape().length == 0) {
			SKINS.remove(p.uuid());
			mc.getTextureManager().release(id);
			mc.getTextureManager().release(capeId);
			return;
		}
		ResourceLocation body = register(mc, id, p.png(), "скин", 64, 64);
		ResourceLocation cape = register(mc, capeId, p.cape(), "плащ", 0, 0);
		if (body == null && cape == null) return;
		SKINS.put(p.uuid(), new Entry(body, cape, p.slim()));
		LOG.info("Игрок {}: получен {}{}", p.uuid(), body != null ? "скин" : "", cape != null ? (body != null ? " и плащ" : "плащ") : "");
	}

	/** Регистрирует PNG как текстуру. w/h = 0 — любой размер 2:1 (плащ, в т.ч. HD). */
	private static ResourceLocation register(Minecraft mc, ResourceLocation id, byte[] png, String what, int w, int h) {
		if (png.length == 0) return null;
		try {
			NativeImage img = NativeImage.read(png);
			boolean ok = w > 0 ? img.getWidth() == w && img.getHeight() == h : img.getWidth() == img.getHeight() * 2 || (img.getWidth() == 22 && img.getHeight() == 17);
			if (!ok) {
				img.close();
				return null;
			}
			mc.getTextureManager().register(id, new DynamicTexture(img));
			return id;
		} catch (Exception e) {
			LOG.warn("{} {} не прочитался: {}", what, id.getPath(), e.toString());
			return null;
		}
	}

	public static void clear() {
		Minecraft mc = Minecraft.getInstance();
		for (UUID u : SKINS.keySet()) {
			mc.getTextureManager().release(ResourceLocation.fromNamespaceAndPath("teaming", "skins/" + u));
			mc.getTextureManager().release(ResourceLocation.fromNamespaceAndPath("teaming", "capes/" + u));
		}
		SKINS.clear();
	}
}
