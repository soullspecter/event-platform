import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Event } from '../events-module/events/entity/event.entity';
import { Registration, AttendanceStatus } from '../registrations/entities/registration.entity';

@Injectable()
export class AttendanceService {
    constructor(
        @InjectRepository(Event)
        private readonly eventsRepository: Repository<Event>,
        @InjectRepository(Registration)
        private readonly registrationsRepository: Repository<Registration>,
    ) {}

    async getEvents() {
        return this.eventsRepository.find({
            select: {
                eventId: true,
                title: true,
                startDate: true,
                endDate: true,
                status: true,
            },
            order: { startDate: 'DESC', eventId: 'DESC' },
        });
    }

    async getEventParticipants(eventId: number) {
        const event = await this.eventsRepository.findOne({
            where: { eventId },
            select: { eventId: true, title: true, startDate: true, endDate: true },
        });
        if (!event) throw new NotFoundException('Мероприятие не найдено');

        const participants = await this.registrationsRepository.find({
            where: { eventId },
            relations: { user: true },
            order: { registeredAt: 'ASC', registrationId: 'ASC' },
        });

        return {
            event,
            total: participants.length,
            counts: {
                pending: participants.filter((item) => item.attendanceStatus === 'pending').length,
                present: participants.filter((item) => item.attendanceStatus === 'present').length,
                absent: participants.filter((item) => item.attendanceStatus === 'absent').length,
            },
            participants: participants.map((item) => ({
                registrationId: item.registrationId,
                userId: item.userId,
                eventId: item.eventId,
                registeredAt: item.registeredAt,
                attendanceStatus: item.attendanceStatus,
                attendanceMarkedAt: item.attendanceMarkedAt,
                participant: item.user
                    ? {
                          userId: item.user.userId,
                          firstName: item.user.firstName,
                          lastName: item.user.lastName,
                          middleName: item.user.middleName,
                          email: item.user.email,
                      }
                    : null,
            })),
        };
    }

    async updateAttendance(registrationId: number, moderatorId: number, status: AttendanceStatus) {
        const registration = await this.registrationsRepository.findOne({ where: { registrationId } });
        if (!registration) throw new NotFoundException('Регистрация не найдена');

        registration.attendanceStatus = status;
        registration.attendanceMarkedAt = new Date();
        registration.attendanceMarkedBy = moderatorId;

        const saved = await this.registrationsRepository.save(registration);
        return {
            registrationId: saved.registrationId,
            eventId: saved.eventId,
            userId: saved.userId,
            attendanceStatus: saved.attendanceStatus,
            attendanceMarkedAt: saved.attendanceMarkedAt,
            attendanceMarkedBy: saved.attendanceMarkedBy,
        };
    }
}
