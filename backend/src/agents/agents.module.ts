import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { DocumentsModule } from '../documents/documents.module';
import { PreferencesModule } from '../preferences/preferences.module';
import { AgentsController } from './agents.controller';
import { AgentsService } from './agents.service';
import { DataExtractionAgent } from './data-extraction.agent';
import { DocumentAnalysisAgent } from './document-analysis.agent';
import { DocumentComparisonAgent } from './document-comparison.agent';
import { AgentOrchestrator } from './orchestrator.service';
import { ReportGenerationAgent } from './report-generation.agent';
import { ResearchAgent } from './research.agent';

@Module({
  imports: [AiModule, DocumentsModule, PreferencesModule],
  controllers: [AgentsController],
  providers: [
    DocumentAnalysisAgent,
    ResearchAgent,
    DataExtractionAgent,
    DocumentComparisonAgent,
    ReportGenerationAgent,
    AgentOrchestrator,
    AgentsService,
  ],
  exports: [AgentOrchestrator, AgentsService],
})
export class AgentsModule {}
