import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import {
  listAgentRunsQuerySchema,
  runAgentSchema,
  type ListAgentRunsQuery,
  type RunAgentDto,
} from './agents.schemas';
import { AgentsService } from './agents.service';

const AI_THROTTLE = { default: { limit: 10, ttl: 60_000 } };

@Controller('agents')
export class AgentsController {
  constructor(private readonly agents: AgentsService) {}

  @Get()
  list() {
    return this.agents.available();
  }

  @Throttle(AI_THROTTLE)
  @Post('run')
  run(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(runAgentSchema)) body: RunAgentDto,
  ) {
    return this.agents.run(user.id, body);
  }

  @Get('runs')
  history(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(listAgentRunsQuerySchema))
    query: ListAgentRunsQuery,
  ) {
    return this.agents.list(user.id, query);
  }

  @Get('runs/:id')
  getOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.agents.getOne(user.id, id);
  }

  @Delete('runs/:id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.agents.remove(user.id, id);
  }
}
