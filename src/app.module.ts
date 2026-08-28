import { Module } from "@nestjs/common";
import { LoggerModule } from "nestjs-pino";
import { StatusModule } from "./status";

@Module({
    imports: [
        LoggerModule.forRoot({
            pinoHttp: {
                transport: {
                    target: 'pino-pretty',
                    options: {
                        colorize: true,
                        singleLine: true,
                    },
                },
            },
        }),
        StatusModule,
    ],
})
export class AppModule { }