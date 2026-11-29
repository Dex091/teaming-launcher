package dev.teaming.guard.mixin;

import com.mojang.renderpearl.api.commands.RenderPass;
import com.mojang.renderpearl.frontend.FrontendRenderPass;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Защита от вылета «Scissor … is out of bounds for render area».
 * Некоторые моды интерфейса (анимированный хотбар и т. п.) на кадр задают область обрезки чуть за краем экрана —
 * чаще всего при Alt+Tab или смене размера окна. Minecraft 26.3 в этом случае роняет игру.
 * Здесь такая область просто подрезается по краю экрана: выглядит так же, а игра не падает.
 */
@Mixin(FrontendRenderPass.class)
public abstract class ScissorClampMixin {
	@Unique
	private static final Logger TEAMING_LOG = LoggerFactory.getLogger("teaming-guard");
	@Unique
	private static boolean teaming$warned;

	@Shadow
	@Final
	private RenderPass.RenderArea renderArea;

	@Shadow
	public abstract void enableScissor(int x, int y, int width, int height);

	@Inject(method = "enableScissor", at = @At("HEAD"), cancellable = true)
	private void teaming$clampScissor(int x, int y, int width, int height, CallbackInfo ci) {
		RenderPass.RenderArea a = this.renderArea;
		int ax = a.x();
		int ay = a.y();
		int ar = ax + a.width();
		int ab = ay + a.height();
		if (width > 0 && height > 0 && x >= ax && y >= ay && x + width <= ar && y + height <= ab) return; // всё в порядке
		int x0 = Math.max(ax, Math.min(x, ar - 1));
		int y0 = Math.max(ay, Math.min(y, ab - 1));
		int x1 = Math.max(x0 + 1, Math.min(x + Math.max(width, 0), ar));
		int y1 = Math.max(y0 + 1, Math.min(y + Math.max(height, 0), ab));
		if (!teaming$warned) {
			teaming$warned = true;
			TEAMING_LOG.warn("Область обрезки {}x{} в ({}, {}) выходила за экран {}x{} — подрезана, вылета не будет", width, height, x, y, a.width(), a.height());
		}
		ci.cancel();
		enableScissor(x0, y0, x1 - x0, y1 - y0);
	}
}
