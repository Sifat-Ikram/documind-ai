import { Module } from '@nestjs/common';
import { AiService } from './ai.service';
import { TaskDetectorService } from './task-detector.service';
import { WorkflowsService } from './workflows.service';

@Module({
  providers: [AiService, TaskDetectorService, WorkflowsService],
  exports: [AiService, TaskDetectorService, WorkflowsService],
})
export class AiModule {}
