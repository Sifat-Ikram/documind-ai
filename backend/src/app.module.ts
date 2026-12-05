import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { validateEnv } from './config/env';
import { PrismaModule } from './prisma/prisma.module';
import { HealthModule } from './health/health.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { DocumentsModule } from './documents/documents.module';
import { AiModule } from './ai/ai.module';
import { AnalysesModule } from './analyses/analyses.module';
import { ChatModule } from './chat/chat.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { CategoriesModule } from './categories/categories.module';
import { TrashModule } from './trash/trash.module';
import { CronModule } from './cron/cron.module';
import { PreferencesModule } from './preferences/preferences.module';
import { TagsModule } from './tags/tags.module';
import { CollectionsModule } from './collections/collections.module';
import { BulkModule } from './bulk/bulk.module';
import { AccessModule } from './access/access.module';
import { SharingModule } from './sharing/sharing.module';
import { VersionsModule } from './versions/versions.module';
import { GeneratorModule } from './generator/generator.module';
import { SearchModule } from './search/search.module';
import { ConverterModule } from './converter/converter.module';
import { ContactModule } from './contact/contact.module';
import { UserDataModule } from './user-data/user-data.module';
import { AdminModule } from './admin/admin.module';
import { FeedbackModule } from './feedback/feedback.module';
import { UsageModule } from './usage/usage.module';
import { AgentsModule } from './agents/agents.module';
import { ApiMetricsInterceptor } from './usage/api-metrics.interceptor';
import { OriginGuard } from './common/guards/origin.guard';
import { ObserveModule } from './observability/observe';

@Module({
  imports: [
    // First: Observe instruments the providers registered after it.
    ObserveModule.forRoot({
      serviceId: 'documind-api',
      // Local runs stay quiet; production reports when credentials are set.
      enabled: process.env.NODE_ENV === 'production',
    }),
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    PrismaModule,
    HealthModule,
    UsersModule,
    AuthModule,
    DocumentsModule,
    AiModule,
    AnalysesModule,
    ChatModule,
    DashboardModule,
    CategoriesModule,
    TrashModule,
    CronModule,
    PreferencesModule,
    TagsModule,
    CollectionsModule,
    BulkModule,
    AccessModule,
    SharingModule,
    VersionsModule,
    GeneratorModule,
    SearchModule,
    ConverterModule,
    ContactModule,
    UserDataModule,
    UsageModule,
    AdminModule,
    FeedbackModule,
    AgentsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: OriginGuard },
    { provide: APP_INTERCEPTOR, useClass: ApiMetricsInterceptor },
  ],
})
export class AppModule {}
