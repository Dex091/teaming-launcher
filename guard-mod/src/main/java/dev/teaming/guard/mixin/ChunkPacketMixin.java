package dev.teaming.guard.mixin;

import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import dev.teaming.guard.OreHider;
import net.minecraft.network.protocol.game.ClientboundLevelChunkPacketData;
import net.minecraft.world.level.chunk.LevelChunk;
import net.minecraft.world.level.chunk.LevelChunkSection;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

/** Пакет чанка: размер и содержимое считаются по одним и тем же секциям — со спрятанной рудой. */
@Mixin(ClientboundLevelChunkPacketData.class)
abstract class ChunkPacketMixin {
	@WrapOperation(method = { "calculateChunkSize", "extractChunkData" }, at = @At(value = "INVOKE", target = "Lnet/minecraft/world/level/chunk/LevelChunk;getSections()[Lnet/minecraft/world/level/chunk/LevelChunkSection;"))
	private static LevelChunkSection[] teaming$hideOres(LevelChunk chunk, Operation<LevelChunkSection[]> original) {
		return OreHider.sections(chunk, original.call(chunk));
	}
}
