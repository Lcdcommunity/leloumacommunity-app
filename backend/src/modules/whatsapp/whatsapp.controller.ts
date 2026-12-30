// backend/src/modules/whatsapp/whatsapp.controller.ts
//
// v1.0 — 🆕 Webhook Meta (`/api/whatsapp/webhook`), état public et « mon numéro ».
//
import { Body, Controller, ForbiddenException, Get, Header, HttpCode, Logger, Post, Query, Req, UseGuards } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Request } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser } from '../../common/types/auth-user.type';
import { WhatsappService } from './whatsapp.service';
import { safeEqual, validSignature, whatsappConfig } from './whatsapp.policy';

@Controller()
export class WhatsappController {
  private readonly logger = new Logger('WhatsApp');

  constructor(private readonly service: WhatsappService) {}

  /** Contrôle de l'adresse par Meta lors de la configuration. */
  @Get('whatsapp/webhook')
  @SkipThrottle()
  @Header('Content-Type', 'text/plain')
  verify(@Query('hub.mode') mode: string, @Query('hub.verify_token') token: string, @Query('hub.challenge') challenge: string): string {
    const config = whatsappConfig();
    if (!config || mode !== 'subscribe' || !safeEqual(String(token ?? ''), config.verifyToken)) {
      this.logger.warn('Contrôle du webhook refusé : vérifiez les variables WHATSAPP_* (WHATSAPP_VERIFY_TOKEN identique chez Meta).');
      throw new ForbiddenException();
    }
    return String(challenge ?? '').replace(/[^\w-]/g, '');
  }

  @Post('whatsapp/webhook')
  @SkipThrottle()
  @HttpCode(200)
  async receive(@Req() req: Request & { rawBody?: Buffer }, @Body() body: object) {
    const config = whatsappConfig();
    const signature = req.headers['x-hub-signature-256'];
    if (!config || !validSignature(req.rawBody, typeof signature === 'string' ? signature : undefined, config.appSecret)) {
      this.logger.warn('Message WhatsApp refusé : signature invalide (WHATSAPP_APP_SECRET = clé secrète de l’application Meta).');
      throw new ForbiddenException();
    }
    await this.service.receive(body);
    return { received: true };
  }

  /** Le site n'affiche les boutons WhatsApp que si c'est configuré. */
  @Get('public/whatsapp')
  status() {
    const config = whatsappConfig();
    return { enabled: !!config, number: config?.number ?? null };
  }

  @Get('whatsapp/me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: AuthUser) {
    return this.service.myNumber(user.id);
  }
}
