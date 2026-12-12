import { useMemo } from 'preact/hooks';
import { summarize } from './calc';
import { db } from './db';
import { useLiveQuery } from './hooks';
import type { Car, Fillup, ServiceItem, ServiceRecord } from './model';
import { todayIso } from './numbers';
import { serviceStatuses, type ServiceStatus, type StatusContext } from './service';

export interface ServiceData {
  items: ServiceItem[];
  records: ServiceRecord[];
  statuses: ServiceStatus[];
  ctx: StatusContext;
}

export function serviceContext(fillups: readonly Fillup[], records: readonly ServiceRecord[], today = todayIso()): StatusContext {
  const readings = [...fillups.map((f) => f.odometer), ...records.map((r) => r.odometer ?? 0)];
  const odometer = readings.length ? Math.max(...readings) : null;
  return { odometer: odometer || null, kmPerDay: summarize(fillups).kmPerDay, today };
}

export function useService(car: Car | undefined, fillups: readonly Fillup[]): ServiceData {
  const items = useLiveQuery<ServiceItem[]>(
    () => (car?.id != null ? db.serviceItems.where('carId').equals(car.id).toArray() : []),
    [car?.id],
    [],
  );
  const records = useLiveQuery<ServiceRecord[]>(
    () => (car?.id != null ? db.serviceRecords.where('carId').equals(car.id).toArray() : []),
    [car?.id],
    [],
  );
  return useMemo(() => {
    const ctx = serviceContext(fillups, records);
    return { items, records, statuses: serviceStatuses(items, records, ctx), ctx };
  }, [items, records, fillups]);
}
