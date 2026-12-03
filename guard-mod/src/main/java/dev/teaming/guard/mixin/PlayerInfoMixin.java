package dev.teaming.guard.mixin;

import com.mojang.authlib.GameProfile;
import dev.teaming.guard.ClientSkins;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.client.resources.PlayerSkin;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Если сервер Teaming прислал скин этого игрока — показываем его вместо стандартного. */
@Mixin(PlayerInfo.class)
public abstract class PlayerInfoMixin {
	@Shadow
	public abstract GameProfile getProfile();

	@Inject(method = "getSkin", at = @At("RETURN"), cancellable = true)
	private void teaming$skin(CallbackInfoReturnable<PlayerSkin> cir) {
		ClientSkins.Entry e = ClientSkins.get(getProfile().getId());
		if (e == null) return;
		PlayerSkin o = cir.getReturnValue();
		// плащ рисует сама игра: он развевается и прижимается, как настоящий; элитры берут ту же текстуру
		cir.setReturnValue(new PlayerSkin(
				e.texture() != null ? e.texture() : o.texture(),
				e.texture() != null ? null : o.textureUrl(),
				e.cape() != null ? e.cape() : o.capeTexture(),
				e.cape() != null ? e.cape() : o.elytraTexture(),
				e.texture() != null ? (e.slim() ? PlayerSkin.Model.SLIM : PlayerSkin.Model.WIDE) : o.model(),
				o.secure()));
	}
}
