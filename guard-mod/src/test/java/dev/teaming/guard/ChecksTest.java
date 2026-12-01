package dev.teaming.guard;

import static org.junit.jupiter.api.Assertions.*;

import java.awt.image.BufferedImage;
import java.util.List;
import org.junit.jupiter.api.Test;

class ChecksTest {
	@Test
	void jvmArgs() {
		List<String> bad = Checks.badJvmArgs(List.of("-Xmx6G", "-Dteaming.key=C:/k", "-javaagent:C:/cheat.jar", "-Dfabric.addMods=C:/x", "-agentlib:jdwp=transport=dt_socket", "-XX:+UseG1GC"));
		assertEquals(List.of("-javaagent:C:/cheat.jar", "-Dfabric.addMods=C:/x", "-agentlib:jdwp=transport=dt_socket"), bad);
	}

	@Test
	void transparency() {
		BufferedImage img = new BufferedImage(16, 16, BufferedImage.TYPE_INT_ARGB);
		for (int y = 0; y < 16; y++) for (int x = 0; x < 16; x++) img.setRGB(x, y, 0xFF808080);
		assertEquals(0, Checks.transparentShare(img));
		for (int y = 0; y < 8; y++) for (int x = 0; x < 16; x++) img.setRGB(x, y, 0x10808080);
		assertEquals(0.5, Checks.transparentShare(img), 1e-9);
	}

	/** Честный прыжок и свободное падение по физике игры не должны давать ни одного нарушения после первого тика. */
	@Test
	void legitFallHasGravity() {
		double vy = 0.42, prev = 0;
		int flagged = 0;
		for (int t = 0; t < 200; t++) {
			if (t > 0 && Checks.gravityIgnored(vy, prev)) flagged++;
			prev = vy;
			vy = (vy - 0.08) * 0.98;
		}
		assertEquals(0, flagged);
	}

	@Test
	void flyIgnoresGravity() {
		assertTrue(Checks.gravityIgnored(0, 0)); // зависание
		assertTrue(Checks.gravityIgnored(-0.04, -0.04)); // «антикик»: медленное снижение с постоянной скоростью
		assertTrue(Checks.gravityIgnored(0.3, 0.3)); // подъём
		assertFalse(Checks.gravityIgnored(-3.9, -3.9)); // предельная скорость падения
	}

	@Test
	void angle() {
		assertEquals(0, Checks.angleDeg(0, 0, 1, 0, 0, 5), 1e-6);
		assertEquals(180, Checks.angleDeg(0, 0, 1, 0, 0, -5), 1e-6);
		assertEquals(90, Checks.angleDeg(0, 0, 1, 3, 0, 0), 1e-6);
	}

	@Test
	void mining() {
		assertFalse(Checks.suspiciousMining(5, 0, 6, 20)); // мало жил — рано судить
		assertTrue(Checks.suspiciousMining(6, 50, 6, 20)); // 6 жил на 50 блоков камня
		assertFalse(Checks.suspiciousMining(6, 600, 6, 20)); // честная ветка шахты
	}

	@Test
	void window() {
		Checks.Window w = new Checks.Window();
		assertEquals(1, w.add(0, 1000));
		assertEquals(2, w.add(500, 1000));
		assertEquals(2, w.add(1400, 1000)); // первое выпало из окна
		w.clear();
		assertEquals(1, w.add(1500, 1000));
	}

	/** Старый конфиг без раздела античита получает значения по умолчанию, частичный — дополняется. */
	@Test
	void configDefaults() {
		var gson = new com.google.gson.Gson();
		GuardServer.Config old = gson.fromJson("{\"packUrl\":\"x\"}", GuardServer.Config.class);
		assertEquals("log", old.anticheat.fly);
		assertEquals("log", old.anticheat.clientInject);
		GuardServer.Config part = gson.fromJson("{\"anticheat\":{\"fly\":\"kick\"}}", GuardServer.Config.class);
		assertEquals("kick", part.anticheat.fly);
		assertEquals(8, part.anticheat.flagsToKick);
	}

	/** Xray Ultimate: камень — каркас из тонких пластин; обычный куб и пак с поворотами камня — не X-ray. */
	@Test
	void xrayModel() {
		var p = (java.util.function.Function<String, com.google.gson.JsonObject>) s -> com.google.gson.JsonParser.parseString(s).getAsJsonObject();
		assertEquals("block/xray/stone", Checks.firstModel(p.apply("{\"variants\":{\"\":[{\"model\":\"block/xray/stone\"},{\"model\":\"block/xray/stone_mirrored\"}]}}")));
		assertEquals("block/stone", Checks.firstModel(p.apply("{\"variants\":{\"\":{\"model\":\"block/stone\",\"y\":90}}}")));
		assertTrue(Checks.partialCube(p.apply("{\"elements\":[{\"from\":[0,0,0],\"to\":[16,16,0.5]},{\"from\":[0,0,15.5],\"to\":[16,16,16]}]}")));
		assertFalse(Checks.partialCube(p.apply("{\"elements\":[{\"from\":[0,0,0],\"to\":[16,16,16]}]}")));
	}

	/** Настоящий Xray Ultimate (если лежит в build/xray-test.zip): камень по цепочке parent — каркас. */
	@Test
	void xrayUltimateZip() throws Exception {
		var f = java.nio.file.Path.of("build/xray-test.zip");
		org.junit.jupiter.api.Assumptions.assumeTrue(java.nio.file.Files.exists(f));
		try (var zip = new java.util.zip.ZipFile(f.toFile())) {
			java.util.function.Function<String, com.google.gson.JsonObject> read = path -> {
				var e = zip.getEntry(path);
				if (e == null) return null;
				try (var in = new java.io.InputStreamReader(zip.getInputStream(e), java.nio.charset.StandardCharsets.UTF_8)) {
					return com.google.gson.JsonParser.parseReader(in).getAsJsonObject();
				} catch (java.io.IOException x) {
					return null;
				}
			};
			java.util.function.Function<String, com.google.gson.JsonObject> model = id -> {
				String[] p = id.contains(":") ? id.split(":", 2) : new String[] { "minecraft", id };
				return read.apply("assets/" + p[0] + "/models/" + p[1] + ".json");
			};
			assertTrue(Checks.partialModel(read.apply("assets/minecraft/blockstates/stone.json"), model));
			assertTrue(Checks.partialModel(read.apply("assets/minecraft/blockstates/deepslate.json"), model));
		}
	}
}
