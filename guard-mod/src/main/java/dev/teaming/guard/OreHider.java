package dev.teaming.guard;

import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.tags.BlockTags;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.chunk.LevelChunk;
import net.minecraft.world.level.chunk.LevelChunkSection;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.BlockState;

/**
 * Серверный анти-X-ray: руда, которую не видно ни с одной стороны, уходит игрокам как камень.
 * X-ray моду и ресурспаку показывать нечего — настоящей руды в пакете нет.
 * Стоит рядом с рудой появиться воздуху/воде/стеклу — сервер досылает её настоящий блок.
 */
public final class OreHider {
	private OreHider() {}

	/** Включает GuardServer из конфига; в одиночной игре миксины не грузятся вовсе. */
	public static volatile boolean enabled;

	static boolean hidden(BlockState s) {
		return s.is(BlockTags.ORES) || s.is(Blocks.ANCIENT_DEBRIS) || s.is(Blocks.NETHER_QUARTZ_ORE) || s.is(Blocks.NETHER_GOLD_ORE);
	}

	/** Секции для пакета чанка: где была закрытая руда — копия с камнем, остальные как есть. */
	public static LevelChunkSection[] sections(LevelChunk chunk, LevelChunkSection[] real) {
		if (!enabled || !(chunk.getLevel() instanceof ServerLevel level)) return real;
		var dim = level.dimension();
		BlockState fill = dim == Level.NETHER ? Blocks.NETHERRACK.defaultBlockState() : dim == Level.END ? Blocks.END_STONE.defaultBlockState() : null;
		int bx = chunk.getPos().getMinBlockX(), bz = chunk.getPos().getMinBlockZ(), minY = chunk.getMinY();
		BlockPos.MutableBlockPos p = new BlockPos.MutableBlockPos();
		LevelChunkSection[] out = real;
		for (int i = 0; i < real.length; i++) {
			LevelChunkSection s = real[i];
			if (s.hasOnlyAir() || !s.maybeHas(OreHider::hidden)) continue; // быстрый пропуск по палитре
			LevelChunkSection copy = null;
			int by = minY + i * 16;
			for (int y = 0; y < 16; y++)
				for (int z = 0; z < 16; z++)
					for (int x = 0; x < 16; x++) {
						if (!hidden(s.getBlockState(x, y, z)) || exposed(level, chunk, bx + x, by + y, bz + z, p)) continue;
						if (copy == null) {
							if (out == real) out = real.clone();
							out[i] = copy = s.copy();
						}
						copy.setBlockState(x, y, z, fill != null ? fill : by + y < 0 ? Blocks.DEEPSLATE.defaultBlockState() : Blocks.STONE.defaultBlockState(), false);
					}
		}
		return out;
	}

	/** Видна ли руда хоть с одной стороны. Соседний чанк не загружен — считаем видной, чтобы не спрятать руду в пещере на границе. */
	static boolean exposed(ServerLevel level, LevelChunk chunk, int x, int y, int z, BlockPos.MutableBlockPos p) {
		for (Direction d : Direction.values()) {
			int nx = x + d.getStepX(), ny = y + d.getStepY(), nz = z + d.getStepZ();
			if (ny < level.getMinY()) continue; // под низом мира смотреть неоткуда
			if (ny > level.getMaxY()) return true;
			LevelChunk c = (nx >> 4) == chunk.getPos().x() && (nz >> 4) == chunk.getPos().z() ? chunk : level.getChunkSource().getChunkNow(nx >> 4, nz >> 4);
			if (c == null || !c.getBlockState(p.set(nx, ny, nz)).isSolidRender()) return true;
		}
		return false;
	}

	/** Для /teamingguard orecheck: {чанков, руды в мире, руды в пакетах} в радиусе 2 чанков от pos. */
	static int[] check(ServerLevel level, BlockPos pos) {
		int[] r = new int[3];
		for (int dx = -2; dx <= 2; dx++)
			for (int dz = -2; dz <= 2; dz++) {
				LevelChunk c = level.getChunkSource().getChunkNow((pos.getX() >> 4) + dx, (pos.getZ() >> 4) + dz);
				if (c == null) continue;
				r[0]++;
				for (LevelChunkSection s : c.getSections()) r[1] += count(s);
				var buf = new net.minecraft.network.protocol.game.ClientboundLevelChunkPacketData(c).getReadBuffer();
				for (int i = 0; i < c.getSections().length; i++) {
					LevelChunkSection s = new LevelChunkSection(level.palettedContainerFactory());
					s.read(buf); // ровно то, что прочитает клиент
					r[2] += count(s);
				}
			}
		return r;
	}

	private static int count(LevelChunkSection s) {
		if (s.hasOnlyAir() || !s.maybeHas(OreHider::hidden)) return 0;
		int n = 0;
		for (int y = 0; y < 16; y++) for (int z = 0; z < 16; z++) for (int x = 0; x < 16; x++) if (hidden(s.getBlockState(x, y, z))) n++;
		return n;
	}

	/** Блок в pos стал прозрачным — соседняя руда больше не закрыта: шлём игрокам её настоящий вид. */
	public static void reveal(ServerLevel level, BlockPos pos) {
		BlockPos.MutableBlockPos p = new BlockPos.MutableBlockPos();
		for (Direction d : Direction.values()) {
			p.setWithOffset(pos, d);
			LevelChunk c = level.getChunkSource().getChunkNow(p.getX() >> 4, p.getZ() >> 4);
			if (c != null && hidden(c.getBlockState(p))) level.getChunkSource().blockChanged(p.immutable());
		}
	}
}
