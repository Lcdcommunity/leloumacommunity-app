// backend/src/modules/form-lists/form-lists.module.ts
//
// v1.0 — 🆕 NOUVEAU : module isolé « listes des formulaires par association ». Importé dans app.module.ts.
//
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { FormListsController, PublicFormListsController, SuperAdminFormListsController } from './form-lists.controller';
import { FormListsService } from './form-lists.service';

@Module({
  imports: [PrismaModule],
  controllers: [FormListsController, PublicFormListsController, SuperAdminFormListsController],
  providers: [FormListsService],
})
export class FormListsModule {}
