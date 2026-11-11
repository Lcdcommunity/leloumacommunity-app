// backend/src/modules/users/users-timezone.controller.ts
//
// v1.0 — 🆕 NOUVEAU (fichier isolé) : PATCH /users/me/timezone
//   Enregistre le fuseau horaire détecté par l'appareil du membre, pour que les
//   emails (convocations…) lui soient présentés à SON heure locale.
//   Volontairement séparé de PATCH /users/me : ce dernier envoie une
//   notification « Profil mis à jour » et écrit dans le journal d'audit, ce qui
//   serait envahissant pour une synchronisation silencieuse en arrière-plan.
//
import { BadRequestException, Body, Controller, Patch, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { isValidTimeZone } from '../../common/utils/timezone.util';
import { UpdateTimezoneDto } from './dto/update-timezone.dto';

@Controller('users')
export class UsersTimezoneController {
  constructor(private readonly prisma: PrismaService) {}

  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Patch('me/timezone')
  async updateMyTimezone(@CurrentUser() user: AuthUser, @Body() dto: UpdateTimezoneDto) {
    const timezone = dto.timezone.trim();
    if (!isValidTimeZone(timezone)) {
      throw new BadRequestException('Fuseau horaire invalide.');
    }

    // Seul l'utilisateur connecté (id issu du JWT) est modifié.
    await this.prisma.user.update({
      where: { id: user.id },
      data: { timezone },
      select: { id: true },
    });

    return { timezone };
  }
}
