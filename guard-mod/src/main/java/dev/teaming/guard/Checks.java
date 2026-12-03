package dev.teaming.guard;

import java.awt.image.BufferedImage;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Чистая логика античита без состояния игры — её проверяют тесты. */
public final class Checks {
	private Checks() {}

	/** Модель из blockstates/*.json: первый вариант (объект или список), multipart не разбираем. */
	public static String firstModel(com.google.gson.JsonObject bs) {
		if (!bs.has("variants")) return null;
		for (var e : bs.getAsJsonObject("variants").entrySet()) {
			var v = e.getValue().isJsonArray() ? e.getValue().getAsJsonArray().get(0) : e.getValue();
			return v.getAsJsonObject().get("model").getAsString();
		}
		return null;
	}

	/** Блок по blockstate нарисован не целым кубом: идём по parent до первой модели с elements. model: "ns:path" → JSON или null. */
	public static boolean partialModel(com.google.gson.JsonObject blockstate, java.util.function.Function<String, com.google.gson.JsonObject> model) {
		String id = firstModel(blockstate);
		for (int depth = 0; id != null && depth < 8; depth++) {
			var json = model.apply(id);
			if (json == null) return false;
			if (json.has("elements")) return partialCube(json);
			id = json.has("parent") ? json.get("parent").getAsString() : null;
		}
		return false;
	}

	/** У модели есть элемент меньше целого куба 0..16 — так X-ray паки делают камень «каркасом». */
	public static boolean partialCube(com.google.gson.JsonObject model) {
		for (var el : model.getAsJsonArray("elements")) {
			var from = el.getAsJsonObject().getAsJsonArray("from");
			var to = el.getAsJsonObject().getAsJsonArray("to");
			for (int i = 0; i < 3; i++) if (from.get(i).getAsDouble() > 0 || to.get(i).getAsDouble() < 16) return true;
		}
		return false;
	}

	/** Аргументы JVM, через которые в игру подгружают чужой код (инжект-клиенты). */
	public static List<String> badJvmArgs(List<String> args) {
		List<String> out = new ArrayList<>();
		for (String a : args) {
			String l = a.toLowerCase(Locale.ROOT);
			if (l.startsWith("-javaagent") || l.startsWith("-agentpath") || l.startsWith("-agentlib") || l.startsWith("-xbootclasspath")
					|| l.startsWith("-dfabric.addmods") || l.startsWith("-dfabric.loadmods") || l.startsWith("-dfabric.classpathgroups")
					|| l.startsWith("-dfml.modfolders") || l.startsWith("-dfml.mods"))
				out.add(a.length() > 120 ? a.substring(0, 120) : a);
		}
		return out;
	}

	/** Доля почти прозрачных пикселей: у обычной текстуры камня 0, у X-ray пака — большая. */
	public static double transparentShare(BufferedImage img) {
		int w = img.getWidth(), h = img.getHeight(), n = 0;
		for (int y = 0; y < h; y++)
			for (int x = 0; x < w; x++)
				if ((img.getRGB(x, y) >>> 24) < 128) n++;
		return w * h == 0 ? 0 : (double) n / (w * h);
	}

	/** В свободном полёте вертикальная скорость каждый тик падает на ~0.08 (гравитация). Не упала — гравитацию отменили.
	 *  Ближе к предельной скорости падения (-3.92) разница тает — там не проверяем. */
	public static boolean gravityIgnored(double dy, double prevDy) {
		return dy > -2.0 && dy >= prevDy - 0.03;
	}

	/** Угол в градусах между взглядом и направлением на цель. */
	public static double angleDeg(double lx, double ly, double lz, double tx, double ty, double tz) {
		double len = Math.sqrt(lx * lx + ly * ly + lz * lz) * Math.sqrt(tx * tx + ty * ty + tz * tz);
		if (len == 0) return 0;
		return Math.toDegrees(Math.acos(Math.max(-1, Math.min(1, (lx * tx + ly * ty + lz * tz) / len))));
	}

	/** Слишком мало пустой породы на одну жилу редкой руды — похоже на X-ray. */
	public static boolean suspiciousMining(int veins, int filler, int minVeins, double maxFillerPerVein) {
		return veins >= minVeins && filler < veins * maxFillerPerVein;
	}

	/** Сколько нарушений за последнее окно времени. */
	public static final class Window {
		private final ArrayDeque<Long> times = new ArrayDeque<>();

		public int add(long now, long windowMs) {
			times.addLast(now);
			while (!times.isEmpty() && now - times.peekFirst() > windowMs) times.removeFirst();
			return times.size();
		}

		public void clear() {
			times.clear();
		}
	}
}
