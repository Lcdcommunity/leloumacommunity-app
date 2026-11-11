// backend/src/modules/contracts/contracts.controller.ts
//
// v1.0 — 🆕 NOUVEAU : routes du contrat.
//   • PUBLIC (sans connexion, protégées par le lien personnel + quotas par IP) :
//       GET  /public/contracts/:token          lecture du contrat
//       GET  /public/contracts/:token/pdf      PDF (signé ou non)
//       POST /public/contracts/:token/code     envoie le code à 4 chiffres par e-mail
//       POST /public/contracts/:token/sign     signe (code + nom + case d'acceptation)
//   • GRAND CHEF (SYSTEM_ADMIN) :
//       POST /system-admin/contracts/preview
//       GET  /system-admin/associations/:id/contracts
//       POST /system-admin/associations/:id/contracts      (contrat pour une association existante)
//       GET  /system-admin/contracts/:contractId/pdf
//       POST /system-admin/contracts/:contractId/resend
//       POST /system-admin/contracts/:contractId/cancel
//
import {
  Body, Controller, Get, Header, Param, Post, Req, StreamableFile, UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { ContractsService, ClientInfo } from './contracts.service';
import type { ContractTermsInput } from './contract.types';

@Controller('public/contracts')
export class PublicContractsController {
  constructor(private readonly contracts: ContractsService) {}

  @Get(':token')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  view(@Param('token') token: string) {
    return this.contracts.publicView(token);
  }

  @Get(':token/pdf')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  async pdf(@Param('token') token: string) {
    const { buffer, filename } = await this.contracts.publicPdf(token);
    return new StreamableFile(buffer, {
      type: 'application/pdf',
      disposition: `attachment; filename="${filename}"`,
    });
  }

  @Post(':token/code')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  requestCode(@Param('token') token: string) {
    return this.contracts.requestCode(token);
  }

  @Post(':token/sign')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  sign(
    @Param('token') token: string,
    @Body() body: { code?: string; signerName?: string; accepted?: boolean },
    @Req() req: Request,
  ) {
    const ua = req.headers['user-agent'];
    return this.contracts.sign(token, body, req.ip ?? req.socket?.remoteAddress ?? null, typeof ua === 'string' ? ua : null);
  }
}

@Controller('system-admin')
@UseGuards(JwtAuthGuard, RolesGuard)
export class SystemAdminContractsController {
  constructor(private readonly contracts: ContractsService) {}

  @Post('contracts/preview')
  @Roles(UserRole.SYSTEM_ADMIN)
  preview(@Body() body: { client: ClientInfo; contract: ContractTermsInput }) {
    return this.contracts.preview(body);
  }

  @Get('associations/:id/contracts')
  @Roles(UserRole.SYSTEM_ADMIN)
  list(@Param('id') id: string) {
    return this.contracts.listForAssociation(id);
  }

  @Post('associations/:id/contracts')
  @Roles(UserRole.SYSTEM_ADMIN)
  createForExisting(@Param('id') id: string, @Body() body: ContractTermsInput, @CurrentUser() user: AuthUser) {
    return this.contracts.createForExistingAssociation(id, body, user?.id);
  }

  @Get('contracts/:contractId/pdf')
  @Roles(UserRole.SYSTEM_ADMIN)
  async pdf(@Param('contractId') contractId: string) {
    const { buffer, filename } = await this.contracts.pdfForContract(contractId);
    return new StreamableFile(buffer, {
      type: 'application/pdf',
      disposition: `attachment; filename="${filename}"`,
    });
  }

  @Post('contracts/:contractId/resend')
  @Roles(UserRole.SYSTEM_ADMIN)
  resend(@Param('contractId') contractId: string) {
    return this.contracts.resend(contractId);
  }

  @Post('contracts/:contractId/cancel')
  @Roles(UserRole.SYSTEM_ADMIN)
  cancel(@Param('contractId') contractId: string) {
    return this.contracts.cancel(contractId);
  }
}
