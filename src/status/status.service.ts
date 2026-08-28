import { Injectable } from "@nestjs/common";
import { InjectPinoLogger, PinoLogger } from "nestjs-pino";
import * as os from 'os';

@Injectable()
export class StatusService {
    private requestCount = 0;
    private readonly startTime = Date.now();

    constructor(
        @InjectPinoLogger(StatusService.name)
        private readonly logger: PinoLogger,
    ) { }

    getStatus(): { status: string; servedBy: string; timestamp: string } {
        this.requestCount++;
        const hostname = os.hostname();

        this.logger.info(
            { requestCount: this.requestCount, hostname, uptimeMs: Date.now() - this.startTime },
            'Generating status response',
        );

        return {
            status: 'ok',
            servedBy: hostname,
            timestamp: new Date().toISOString(),
        };
    }

    runHeavyCalculation(iterations: number): {
        servedBy: string
        duration: string
        iterations: number
        result: string
    } {
        const start = Date.now()
        let result = 0
        for (let i = 0; i < iterations; i++) {
            result += Math.sqrt(i) * Math.atan(i)
        }
        const duration = Date.now() - start
        const hostname = os.hostname()
        this.requestCount++
        this.logger.info(
            { requestCount: this.requestCount, hostname, duration: `${duration}ms`, iterations },
            'Heavy task completed',
        );
        return { servedBy: hostname, duration: `${duration}ms`, iterations, result: "completed" }
    }

    getMetrics(): {
        servedBy: string
        requestCount: number
        uptimeSeconds: number
        memoryUsageMB: number
        timestamp: string
    } {
        this.requestCount++
        const hostname = os.hostname()
        const uptimeSeconds = Math.floor((Date.now() - this.startTime) / 1000)
        const memoryUsageMB = Math.round(process.memoryUsage().heapUsed / 1024 / 1024 * 100) / 100
        return {
            servedBy: hostname,
            requestCount: this.requestCount,
            uptimeSeconds,
            memoryUsageMB,
            timestamp: new Date().toISOString(),
        }
    }
}