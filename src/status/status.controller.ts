import { Controller, Get, Query } from "@nestjs/common";
import { StatusService } from "./status.service";
import { InjectPinoLogger, PinoLogger } from "nestjs-pino";

@Controller('api')
export class StatusController {
    constructor(
        private readonly statusService: StatusService,
        @InjectPinoLogger(StatusController.name)
        private readonly logger: PinoLogger,
    ) { }

    @Get('status')
    getStatus() {
        const status = this.statusService.getStatus();
        this.logger.info({ status }, 'Status check requested');
        return status;
    }

    @Get('heavy')
    handleHeavyTask(@Query('load') load: string) {
        const iterations = parseInt(load, 10) || 1_000_000;
        this.logger.info({ iterations }, 'Heavy task requested');
        return this.statusService.runHeavyCalculation(iterations);
    }

    @Get('metrics')
    getMetrics() {
        const metrics = this.statusService.getMetrics();
        this.logger.info({ metrics }, 'Metrics requested');
        return metrics;
    }
}