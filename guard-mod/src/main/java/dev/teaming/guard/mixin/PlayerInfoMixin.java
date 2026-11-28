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
		// плащ рисует сама игра: он развевается и прижимается, как настоящий; элитры берут ту же текстуру
		cir.setReturnValue(new PlayerSkin(
				e.texture() != null ? e.texture() : o.body(),
				e.cape() != null ? e.cape() : o.cape(),
				e.cape() != null ? e.cape() : o.elytra(),
				e.texture() != null ? (e.slim() ? PlayerModelType.SLIM : PlayerModelType.WIDE) : o.model(),
				o.secure()));
	}
}
