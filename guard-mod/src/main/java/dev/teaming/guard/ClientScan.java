package dev.teaming.guard;

import java.lang.management.ManagementFactory;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import net.fabricmc.loader.api.FabricLoader;
import net.fabricmc.loader.api.ModContainer;
import net.fabricmc.loader.api.metadata.ModOrigin;
import net.minecraft.client.Minecraft;
import net.minecraft.resources.Identifier;

/**
 * Клиентская разведка для античита. Взломанный клиент может её вырезать, поэтому это лишь барьер от
 * готовых читов «скачал и запустил». Строки уходят серверу при входе: "inject:…", "xray:…" или "shader:<пак>|<sha1>".
 */
final class ClientScan {
	private ClientScan() {}

	private static com.google.gson.JsonObject read(net.minecraft.server.packs.resources.Resource r) throws java.io.IOException {
		try (var in = r.openAsReader()) {
			return com.google.gson.JsonParser.parseReader(in).getAsJsonObject();
		}
	}

	/** Главные классы популярных чит-клиентов: если они в процессе, но не в папке mods — их подгрузили инжектом. */
	private static final String[] CHEAT_CLASSES = {
			"meteordevelopment.meteorclient.MeteorClient",
			"net.wurstclient.WurstClient",
			"net.ccbluex.liquidbounce.LiquidBounce",
			"baritone.api.BaritoneAPI",
	};

	/** Текстуры, которые X-ray паки делают прозрачными. */
	private static final String[] STONE = { "stone", "deepslate", "netherrack", "tuff", "granite", "diorite", "andesite", "dirt", "gravel", "basalt_side", "blackstone", "end_stone" };

	/** Можно с любого потока. */
	static List<String> inject() {
		List<String> out = new ArrayList<>();
		try {
			for (String a : Checks.badJvmArgs(ManagementFactory.getRuntimeMXBean().getInputArguments())) out.add("inject:jvm " + a);
		} catch (Throwable ignored) {}
		for (ModContainer mod : FabricLoader.getInstance().getAllMods()) {
			if (mod.getContainingMod().isPresent() || "builtin".equals(mod.getMetadata().getType())) continue;
			ModOrigin.Kind kind = mod.getOrigin().getKind();
			if (kind != ModOrigin.Kind.PATH) out.add("inject:mod " + mod.getMetadata().getId() + " (" + kind + ")"); // не из jar-файла — список jar его не покажет
		}
		ClassLoader cl = ClientScan.class.getClassLoader();
		for (String c : CHEAT_CLASSES) {
			try {
				Class.forName(c, false, cl);
				out.add("inject:class " + c);
			} catch (Throwable ignored) {}
		}
		return out;
	}

	/** Только в потоке клиента: ресурсы игры читаются там. */
	static List<String> xray(Minecraft mc) {
		List<String> out = new ArrayList<>();
		var rm = mc.getResourceManager();
		for (String b : STONE) {
			try {
				var res = rm.getResource(Identifier.withDefaultNamespace("textures/block/" + b + ".png"));
				if (res.isEmpty()) continue;
				java.awt.image.BufferedImage img;
				try (var in = res.get().open()) {
					img = javax.imageio.ImageIO.read(in);
				}
				if (img != null && Checks.transparentShare(img) > 0.25) out.add("xray:прозрачный " + b + " в " + res.get().sourcePackId());
			} catch (Throwable ignored) {}
			// другие паки (Xray Ultimate) текстуру не трогают, а меняют модель: вместо куба — тонкие рёбра
			try {
				var bs = rm.getResource(Identifier.withDefaultNamespace("blockstates/" + b + ".json"));
				if (bs.isEmpty() || "vanilla".equals(bs.get().sourcePackId())) continue;
				String model = Checks.firstModel(read(bs.get()));
				for (int depth = 0; model != null && depth < 8; depth++) {
					Identifier id = Identifier.parse(model);
					var m = rm.getResource(Identifier.fromNamespaceAndPath(id.getNamespace(), "models/" + id.getPath() + ".json"));
					if (m.isEmpty()) break;
					var json = read(m.get());
					if (json.has("elements")) {
						if (Checks.partialCube(json)) out.add("xray:модель " + b + " в " + bs.get().sourcePackId());
						break;
					}
					model = json.has("parent") ? json.get("parent").getAsString() : null;
				}
			} catch (Throwable ignored) {}
		}
		// шейдеры ресурспака умеют показывать руду сквозь камень; паки из сборки сервер узнает по SHA1 и пропустит
		Set<String> packs = new java.util.TreeSet<>();
		try {
			rm.listResources("shaders", id -> true).values().forEach(r -> {
				if (r.sourcePackId().startsWith("file/")) packs.add(r.sourcePackId());
			});
		} catch (Throwable ignored) {}
		for (String p : packs) {
			String sha = "-"; // папка, а не zip — сверить не с чем
			try {
				var f = FabricLoader.getInstance().getGameDir().resolve("resourcepacks").resolve(p.substring(5));
				if (java.nio.file.Files.isRegularFile(f)) sha = Guard.sha1(java.nio.file.Files.readAllBytes(f));
			} catch (Throwable ignored) {}
			out.add("shader:" + p + "|" + sha);
		}
		return out;
	}
}
