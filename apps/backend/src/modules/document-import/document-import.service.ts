import { BadGatewayException, GatewayTimeoutException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';
import { DatabaseService } from '../../config/database.service';
import { locations, locationPlaces } from '../../../drizzle/schema';

@Injectable()
export class DocumentImportService {
    constructor(
        private readonly database: DatabaseService,
        private readonly config: ConfigService,
    ) {}

    async extract(filename: string, bytes: Buffer) {
        const url = this.config.get<string>('DOCUMENT_PROCESSING_URL');
        if (!url) throw new ServiceUnavailableException('Сервис обработки документов не настроен');
        const catalog = await this.database.db
            .select({
                name: locations.name,
                address: locations.address,
                place: locationPlaces.place,
            })
            .from(locations)
            .leftJoin(locationPlaces, eq(locations.locationId, locationPlaces.locationId));

        const form = new FormData();
        form.append('file', new Blob([Uint8Array.from(bytes)]), filename);
        form.append('locations', JSON.stringify(catalog));
        const signal = AbortSignal.timeout(300_000);
        try {
            const response = await fetch(url, { method: 'POST', body: form, signal, redirect: 'error' });
            if (!response.ok) {
                console.error('HTTP status:', response.status);
                console.error('Response:', await response.text());

                throw new BadGatewayException('Сервис обработки документов вернул ошибку');
            }
            const payload = await response.json();
            if (!payload || typeof payload !== 'object' || !Array.isArray(payload.programs) || !Array.isArray(payload.commonSchedule)) {
                throw new BadGatewayException('Некорректный результат обработки документа');
            }
            return payload;
        } catch (error) {
            if (signal.aborted) throw new GatewayTimeoutException('Превышено время обработки документа');
            if (error instanceof BadGatewayException) throw error;
            throw new BadGatewayException('Сервис обработки документов недоступен');
        }
    }
}
