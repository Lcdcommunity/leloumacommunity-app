// backend/src/modules/notifications/push-subscription.controller.ts
//
// v1.1 — 🔥 CORRIGÉ : (1) DELETE ne supprime plus que les abonnements de
//   l'utilisateur connecté et met à jour sa préférence ; (2) nouveau
//   GET /member/push-subscription/public-key : clé publique VAPID du serveur, pour
//   que le web s'abonne avec LA MÊME clé que celle qui signe les envois (plus de
//   dépendance à NEXT_PUBLIC_VAPID_KEY, dont la désynchronisation entre Vercel et
//   le serveur rendait les push muettes) ; (3) l'associationId peut être null
//   (Grand Chef, SYSTEM_ADMIN).
//
import {
  BadRequestException,
  Controller,
  Post,
  Get,
  Body,
  UseGuards,
  Delete,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { PushService } from './push.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import {
  CurrentUser,
  AuthUser,
} from '../../common/decorators/current-user.decorator';
import { PushSubscriptionDto } from './dto/push-subscription.dto';

@Controller('member/push-subscription')
@UseGuards(JwtAuthGuard)
export class PushSubscriptionController {
  constructor(private readonly pushService: PushService) {}

  /** Clé publique VAPID (publique par nature) ; `null` si le push n'est pas configuré côté serveur. */
  @Get('public-key')
  getPublicKey(): { publicKey: string | null } {
    return { publicKey: this.pushService.getPublicKey() };
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async subscribe(
    @CurrentUser() user: AuthUser,
    @Body() dto: PushSubscriptionDto,
  ): Promise<{ success: boolean; message: string }> {
    return this.pushService.saveSubscription(user.id, user.associationId ?? null, dto);
  }

  @Delete()
  @HttpCode(HttpStatus.OK)
  async unsubscribe(
    @CurrentUser() user: AuthUser,
    @Body('endpoint') endpoint: string,
  ): Promise<{ success: boolean; message: string }> {
    if (!endpoint || typeof endpoint !== 'string') {
      throw new BadRequestException('endpoint requis.');
    }
    await this.pushService.removeUserSubscription(user.id, endpoint);
    return { success: true, message: 'Désabonnement réussi' };
  }
}
