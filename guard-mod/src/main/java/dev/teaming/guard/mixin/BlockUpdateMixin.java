package dev.teaming.guard.mixin;

import dev.teaming.guard.OreHider;
import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.level.block.state.BlockState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Любое изменение блока, о котором узнают игроки, может открыть соседнюю руду. */
@Mixin(ServerLevel.class)
abstract class BlockUpdateMixin {
	@Inject(method = "sendBlockUpdated", at = @At("TAIL"))
	private void teaming$revealOres(BlockPos pos, BlockState old, BlockState now, int flags, CallbackInfo ci) {
		if (OreHider.enabled && !now.isSolidRender((ServerLevel) (Object) this, pos)) OreHider.reveal((ServerLevel) (Object) this, pos);
	}
}
