package dev.teaming.guard.mixin;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyArgs;
import org.spongepowered.asm.mixin.injection.invoke.arg.Args;

@Pseudo
@Mixin(targets = "com.sammy.malum.client.renderer.renderpass.ParallelWorldRenderer", remap = false)
public abstract class MalumParallelWorldRendererMixin {
	@ModifyArgs(method = "<init>()V", at = @At(value = "INVOKE",
		target = "Lcom/mojang/blaze3d/pipeline/TextureTarget;<init>(IIZZ)V"), require = 0)
	private void teaming$clampInitialTarget(Args args) {
		teaming$clampTargetSize(args);
	}

	@ModifyArgs(method = "resize(II)V", at = @At(value = "INVOKE",
		target = "Lcom/mojang/blaze3d/pipeline/RenderTarget;resize(IIZ)V"), require = 0)
	private void teaming$clampResizedTarget(Args args) {
		teaming$clampTargetSize(args);
	}

	private static void teaming$clampTargetSize(Args args) {
		// Malum halves the framebuffer dimensions, which can turn a minimized 1x1 window into a 0x0 target.
		args.set(0, Math.max(1, args.<Integer>get(0)));
		args.set(1, Math.max(1, args.<Integer>get(1)));
	}
}
