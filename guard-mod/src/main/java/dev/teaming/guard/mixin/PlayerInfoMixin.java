package dev.teaming.guard.mixin;

import com.mojang.authlib.GameProfile;
import dev.teaming.guard.ClientSkins;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.world.entity.player.PlayerModelType;
import net.minecraft.world.entity.player.PlayerSkin;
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
		ClientSkins.Entry e = ClientSkins.get(getProfile().id());
		if (e == null) return;
		PlayerSkin o = cir.getReturnValue();
		cir.setReturnValue(new PlayerSkin(e.texture(), o.cape(), o.elytra(), e.slim() ? PlayerModelType.SLIM : PlayerModelType.WIDE, o.secure()));
	}
}
