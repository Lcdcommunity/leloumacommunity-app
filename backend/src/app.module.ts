// v+ — 🆕 CANDIDATURES : CandidaciesModule (candidatures aux élections, liste électorale, annonce des résultats).
// v+ — 🆕 RATTRAPAGE RÉGLABLE : PriorMonthsModule (le super admin active / limite les mois d'avant l'inscription).
// v+ — 🆕 WHATSAPP et RÉGLAGE DES VOTES : WhatsappModule, VoteSettingsModule.
// v+ — 🆕 COMPTES : AccountsModule (mot de passe provisoire par un admin).
// backend/src/app.module.ts
// v+ — 🆕 BADGES : NavBadgesModule (compteurs des menus : comptes, cotisations, dépenses à traiter…). Module isolé.
// v+ — 🆕 COMPTES EN ATTENTE : PendingAccountsModule (e-mail au super admin après 5 jours, délai réglable).
//
// v+ — 🆕 COMPLÉTION DU PROFIL : ProfileCompletionModule (alerte « complète ton profil » sur le tableau de bord membre
//   + rappel e-mail tous les 3 jours). Module isolé, aucun autre module modifié.
//
// v+ — 🆕 EMBLÈME PAR ASSOCIATION : EmblemModule (le drapeau affiché sur la carte, le profil et le menu mobile n'est
//   plus écrit en dur ; chaque super admin le choisit). Module isolé.
//
// v+ — 🆕 LISTES DE FORMULAIRES : FormListsModule (communes et villages d'origine, postes, professions, pays gérés
//   par chaque association — remplace les listes écrites en dur dans le web). Module isolé.
//
// v+ — 🆕 RELANCES DE RETARD : LateRemindersModule (push hebdomadaire aux membres en retard de cotisation, envoi manuel
//   filtré par le super admin, bandeau d'accueil membre). Module isolé, aucun autre module modifié.
//
// v+ — 🆕 MENTIONS LÉGALES : LegalProfileModule (modèle unique des mentions légales / politique de confidentialité,
//   variables et sections libres par association). Module isolé, aucun autre module modifié.
//
// v+ — 🆕 VITRINE PUBLIQUE : ShowcaseModule (projets affichés sur la page d'accueil, propres à chaque association —
//   remplace les 6 projets de Lelouma écrits en dur). Module isolé, aucun autre module modifié.
//
// v+ — 🆕 PROJETS (enrichissement) : ProjectLifeModule (journal d'avancement, jalons, financeurs / fonds collectés,
//   indicateurs de cohérence) et ProjectVotesModule (vote anonyme des membres pour MEMBER_APPROVAL_PENDING).
//   Modules isolés, aucun autre module modifié.
//
// v+ — 🆕 PROJETS : ProjectFinanceModule (budget réalisé à côté du budget prévu, rattachement des dépenses aux
//   projets, changement de statut tracé). Module isolé, aucun autre module modifié.
//
// v+ — 🆕 SUIVI DE PROJET : ProjectTrackingModule (fiches de suivi — reboisement, etc. — saisies par les membres,
//   consultables par les admins). Module isolé, aucun autre module modifié.
//
// v+ — 🆕 CONTRAT : ContractsModule (contrat Grand Chef ⇄ association, signature par code e-mail).
//
// Wallet plateforme — 🆕 AJOUT : PlatformWalletModule (wallet du Grand Chef + virements de commission des
//   antennes) et ConsoleSsoModule (connexion unique vers Direct Transf'air). Modules isolés, aucun autre module modifié.
//
import { PendingAccountsModule } from './modules/pending-accounts/pending-accounts.module';
import { NavBadgesModule } from './modules/nav-badges/nav-badges.module';
import { AccountsModule } from './modules/accounts/accounts.module';
import { WhatsappModule } from './modules/whatsapp/whatsapp.module';
import { VoteSettingsModule } from './modules/vote-settings/vote-settings.module';
import { PriorMonthsModule } from './modules/prior-months/prior-months.module';
import { CandidaciesModule } from './modules/candidacies/candidacies.module';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join, isAbsolute } from 'path';

// Config & Guards
import authConfig from './config/auth.config';
import rateLimitConfig from './config/rate-limit.config';
import storageConfig from './config/storage.config';
import swaggerConfig from './config/swagger.config';
import { validateEnv } from './config/validate-env';
import { ThrottlerBehindProxyGuard } from './common/guards/throttler-behind-proxy.guard';

// Core & Shared Modules
import { PrismaModule } from './prisma/prisma.module';

// Feature Modules
import { AuthModule } from './modules/auth/auth.module';
import { PermissionsModule } from './modules/permissions/permissions.module';
import { PreferencesModule } from './modules/preferences/preferences.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { SchedulerModule } from './modules/scheduler/scheduler.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { FileAssetsModule } from './modules/file-assets/file-assets.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { LedgerModule } from './modules/ledger/ledger.module';
import { ContributionsModule } from './modules/contributions/contributions.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { ProjectFinanceModule } from './modules/project-finance/project-finance.module';
import { ProjectLifeModule } from './modules/project-life/project-life.module';
import { ProjectVotesModule } from './modules/project-votes/project-votes.module';
import { LegalProfileModule } from './modules/legal-profile/legal-profile.module';
import { ShowcaseModule } from './modules/public-showcase/showcase.module';
import { LateRemindersModule } from './modules/late-reminders/late-reminders.module';
import { ProfileCompletionModule } from './modules/profile-completion/profile-completion.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { EventsModule } from './modules/events/events.module';
import { SponsorsModule } from './modules/sponsors/sponsors.module';
import { TransfersModule } from './modules/transfers/transfers.module';
// 🔥 NOUVEAU : vue lecture seule des virements pour SUPER_ADMIN (toutes antennes)
import { SuperAdminTransfersModule } from './modules/transfers/super-admin-transfers.module';
import { SystemAdminModule } from './modules/system-admin/system-admin.module';
import { PlatformWalletModule } from './modules/platform-wallet/platform-wallet.module';
import { ConsoleSsoModule } from './modules/console-sso/console-sso.module';
import { PublicModule } from './modules/public/public.module';
import { ContractsModule } from './modules/contracts/contracts.module';
import { ProjectTrackingModule } from './modules/project-tracking/project-tracking.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { MemberModule } from './modules/member/member.module';
import { SuperAdminModule } from './modules/super-admin/super-admin.module';
import { AssociationsModule } from './modules/associations/associations.module';
import { AdminModule } from './modules/admin/admin.module';
import { UsersModule } from './modules/users/users.module';
import { ElectionsModule } from './modules/elections/elections.module';
import { FormListsModule } from './modules/form-lists/form-lists.module';
import { EmblemModule } from './modules/emblem/emblem.module';
// 🔥 NOUVEAU : provisioning automatique des domaines custom (Cloudflare + Vercel)
import { DomainProvisioningModule } from './domain-provisioning/domain-provisioning.module';
// 🔥 NOUVEAU : page de communication email/SMS (admin/super-admin), module
// neuf et isolé — voir backend/src/modules/communications/
import { CommunicationsModule } from './modules/communications/communications.module';
// 🔥 NOUVEAU : cotisation enregistrée par un admin au nom d'un membre
// (membres illettrés) — module neuf et isolé, voir
// backend/src/modules/admin-member-contributions/
import { AdminMemberContributionsModule } from './modules/admin-member-contributions/admin-member-contributions.module';
// 🔥 NOUVEAU : bandeau "actions requises" + panneaux de visibilité (réponses
// aux événements, communications envoyées) pour le dashboard super-admin —
// module neuf et isolé, voir backend/src/modules/super-admin-activity/
import { SuperAdminActivityModule } from './modules/super-admin-activity/super-admin-activity.module';
// 🔥 NOUVEAU : bandeau "actions requises" côté membre (cotisation payée par
// un tiers, événement à confirmer, communication reçue, dépenses/documents/
// informations récents) — module neuf et isolé, voir
// backend/src/modules/member-activity/
import { MemberActivityModule } from './modules/member-activity/member-activity.module';

@Module({
  imports: [
    PendingAccountsModule, // 🆕 rappel e-mail des comptes à valider (module isolé)
    NavBadgesModule, // 🆕 compteurs des badges de navigation (module isolé)
    AccountsModule, // 🆕 mot de passe provisoire donné par un admin (module isolé)
    WhatsappModule, // 🆕 mot de passe oublié et vérification du numéro par WhatsApp (module isolé)
    CandidaciesModule,
    VoteSettingsModule, // 🆕 résultats des votes en direct ou à la clôture (module isolé)
    PriorMonthsModule, // 🆕 réglage du rattrapage des mois d'avant l'inscription (module isolé)
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      load: [authConfig, rateLimitConfig, storageConfig, swaggerConfig],
    }),
    ServeStaticModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const configuredUploadDir =
          config.get<string>('storage.local.uploadDir') || './uploads';
        const rootPath = isAbsolute(configuredUploadDir)
          ? configuredUploadDir
          : join(process.cwd(), configuredUploadDir);
        return [{ rootPath, serveRoot: '/static' }];
      },
    }),
    ThrottlerModule.forRoot([{
      ttl:   Number(process.env.THROTTLE_TTL   ?? 60)  * 1000,
      limit: Number(process.env.THROTTLE_LIMIT ?? 120),
    }]),
    ScheduleModule.forRoot(),
    PrismaModule,

    // --- MODULES MÉTIER ---
    PermissionsModule,
    PreferencesModule,
    AuthModule,
    UploadsModule,
    SchedulerModule,
    NotificationsModule,
    JobsModule,
    FileAssetsModule,
    DocumentsModule, // 🔥 CORRIGÉ : module créé mais jamais enregistré jusqu'ici
    LedgerModule,
    ContributionsModule,
    ProjectsModule,
    ProjectFinanceModule, // 🆕 budget réalisé, rattachement des dépenses, statuts de projet
    ProjectLifeModule, // 🆕 journal d'avancement, jalons, financeurs, indicateurs de cohérence
    ProjectVotesModule, // 🆕 vote des membres (MEMBER_APPROVAL_PENDING)
    LegalProfileModule, // 🆕 mentions légales & confidentialité (modèle unique + profil par association)
    ShowcaseModule, // 🆕 vitrine publique des projets par association (page d'accueil)
    LateRemindersModule, // 🆕 relances push hebdomadaires des membres en retard + bandeau d'accueil
    ProfileCompletionModule, // 🆕 alerte « complète ton profil » + rappel e-mail tous les 3 jours
    ExpensesModule,
    EventsModule,
    SponsorsModule,
    TransfersModule,
    SuperAdminTransfersModule, // 🔥 NOUVEAU
    SystemAdminModule,
    ProjectTrackingModule, // 🆕 suivi de projet (fiches de suivi)
    ContractsModule, // 🆕 contrats Grand Chef ⇄ association (signature par code e-mail)
    PlatformWalletModule, // 🆕 wallet du Grand Chef + virements de commission
    ConsoleSsoModule, // 🆕 connexion unique vers Direct Transf'air
    PublicModule,
    DashboardModule,
    MemberModule,
    SuperAdminModule,
    AssociationsModule,
    AdminModule,
    UsersModule,
    ElectionsModule,
    DomainProvisioningModule, // 🔥 NOUVEAU
    CommunicationsModule, // 🔥 NOUVEAU : communication email/SMS admin/super-admin
    AdminMemberContributionsModule, // 🔥 NOUVEAU : cotiser au nom d'un membre (admin)
    SuperAdminActivityModule, // 🔥 NOUVEAU : dashboard super-admin — actions requises + visibilité
    MemberActivityModule, // 🔥 NOUVEAU : dashboard membre — actions requises + visibilité
    FormListsModule, // 🆕 listes des formulaires, par association
    EmblemModule, // 🆕 emblème (drapeau) par association
  ],
  controllers: [],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerBehindProxyGuard,
    },
  ],
})
export class AppModule {}