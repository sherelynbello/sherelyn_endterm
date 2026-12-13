"use client";

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { getEquipmentPhotoUrl } from "@/lib/equipment-photos";
import type { EquipmentItem, RequestType } from "@/lib/university-store";

export interface FacilityBookingSlot {
  id: string;
  startDate: string;
  dueDate: string;
  pickupTime?: string;
  dueTime?: string;
  status: "Pending" | "Approved";
  type: RequestType;
}

interface FacilityCalendarModalProps {
  facility: EquipmentItem;
  bookings: FacilityBookingSlot[];
  isFacilityDisabled: boolean;
  onClose: () => void;
  onRequestFacility: (facility: EquipmentItem, selectedDate?: string) => void;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function toIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(
    day
  ).padStart(2, "0")}`;
}

export default function FacilityCalendarModal({
  facility,
  bookings,
  isFacilityDisabled,
  onClose,
  onRequestFacility,
}: FacilityCalendarModalProps) {
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const todayIso = toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
  const [selectedDay, setSelectedDay] = useState<string>(todayIso);

  const monthLabel = useMemo(() => {
    return new Date(viewYear, viewMonth, 1).toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    });
  }, [viewYear, viewMonth]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{
      iso: string | null;
      day: number | null;
      dayBookings: FacilityBookingSlot[];
    }> = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ iso: null, day: null, dayBookings: [] });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const iso = toIsoDate(viewYear, viewMonth, d);
      const dayBookings = bookings.filter(
        (b) => b.startDate <= iso && iso <= b.dueDate
      );
      cells.push({ iso, day: d, dayBookings });
    }

    return cells;
  }, [viewYear, viewMonth, bookings]);

  const selectedDayBookings = useMemo(
    () =>
      bookings.filter(
        (b) => b.startDate <= selectedDay && selectedDay <= b.dueDate
      ),
    [bookings, selectedDay]
  );

  function goPrevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function goNextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  const modalContent = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="facility-calendar-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-4 bg-[#111c2d] px-6 py-4 text-white">
          <div className="flex min-w-0 items-center gap-3.5">
            <img
              src={getEquipmentPhotoUrl(facility)}
              alt={facility.name}
              className="h-14 w-20 shrink-0 rounded-xl object-cover ring-1 ring-white/15"
            />
            <div className="min-w-0">
              <p className="text-[11px] font-bold tracking-wider text-[#f0b84c] uppercase">
                Facility Availability Calendar
              </p>
              <h3
                id="facility-calendar-title"
                className="mt-0.5 truncate text-lg font-bold"
              >
                {facility.name}
              </h3>
              <p className="mt-0.5 truncate text-xs text-slate-300">
                {facility.brandModel} · {facility.storageLocation}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close calendar"
            className="shrink-0 cursor-pointer rounded-lg px-2.5 py-1 text-sm font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
          {/* Legend + Month Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
                <span className="h-3 w-3 rounded-full border border-emerald-300 bg-emerald-100" />
                Available
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
                <span className="h-3 w-3 rounded-full border border-amber-300 bg-amber-200" />
                Reserved (Pending)
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
                <span className="h-3 w-3 rounded-full border border-rose-300 bg-rose-200" />
                Currently Borrowed
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-500">
                <span className="h-3 w-3 rounded-full border border-slate-300 bg-slate-200" />
                Past Date (Unavailable)
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={goPrevMonth}
                className="cursor-pointer rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                ← Prev
              </button>
              <span className="min-w-[125px] text-center text-sm font-bold text-slate-800">
                {monthLabel}
              </span>
              <button
                type="button"
                onClick={goNextMonth}
                className="cursor-pointer rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Next →
              </button>
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="mt-4 grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold tracking-wide text-slate-400 uppercase">
            {WEEKDAYS.map((day) => (
              <div key={day} className="py-1">
                {day}
              </div>
            ))}
          </div>

          {/* Calendar Grid */}
          <div className="mt-1 grid grid-cols-7 gap-1.5">
            {calendarCells.map((cell, idx) => {
              if (!cell.iso || cell.day === null) {
                return <div key={`empty-${idx}`} className="h-12 rounded-xl" />;
              }

              const isPast = cell.iso < todayIso;
              const hasApproved = cell.dayBookings.some(
                (b) => b.status === "Approved"
              );
              const hasPending = cell.dayBookings.some(
                (b) => b.status === "Pending"
              );
              const isSelected = cell.iso === selectedDay;
              const isToday = cell.iso === todayIso;

              const statusClasses = isPast
                ? "border-slate-200/70 bg-slate-100 text-slate-400 cursor-not-allowed opacity-60"
                : hasApproved
                ? "border-rose-300 bg-rose-100 text-rose-900 hover:bg-rose-200/70 cursor-pointer"
                : hasPending
                ? "border-amber-300 bg-amber-100 text-amber-900 hover:bg-amber-200/70 cursor-pointer"
                : "border-emerald-200/70 bg-emerald-50/40 text-slate-700 hover:bg-emerald-50 cursor-pointer";

              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={isPast}
                  title={
                    isPast
                      ? "Past dates are unavailable and cannot be selected."
                      : undefined
                  }
                  onClick={() => {
                    if (!isPast) setSelectedDay(cell.iso!);
                  }}
                  className={`relative flex h-12 flex-col items-center justify-center rounded-xl border text-xs font-semibold transition ${statusClasses} ${
                    isSelected && !isPast
                      ? "ring-2 ring-[#111c2d] ring-offset-1"
                      : ""
                  }`}
                >
                  <span>{cell.day}</span>
                  {!isPast && cell.dayBookings.length > 0 && (
                    <span className="mt-0.5 text-[9px] font-bold uppercase">
                      {hasApproved ? "Borrowed" : "Reserved"}
                    </span>
                  )}
                  {isToday && (
                    <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-[#111c2d]" />
                  )}
                </button>
              );
            })}
          </div>

          <p className="mt-3 text-[11px] font-medium text-slate-500">
            Note: Past dates cannot be clicked or selected and are unavailable
            for borrowing or reservation.
          </p>

          {/* Selected Date Schedule */}
          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-800">
                Schedule for {selectedDay}
              </p>
              <span className="text-[11px] font-semibold text-slate-500">
                {selectedDayBookings.length === 0
                  ? "Available"
                  : `${selectedDayBookings.length} booking(s)`}
              </span>
            </div>

            {selectedDayBookings.length === 0 ? (
              <p className="mt-2 text-xs text-emerald-700">
                No reservations or active borrowings on this date — this
                facility is available.
              </p>
            ) : (
              <div className="mt-2.5 space-y-2">
                {selectedDayBookings.map((b) => (
                  <div
                    key={b.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-800">
                        {b.startDate}
                        {b.pickupTime ? ` (${b.pickupTime})` : ""} → {b.dueDate}
                        {b.dueTime ? ` (${b.dueTime})` : ""}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        b.status === "Approved"
                          ? "bg-rose-100 text-rose-800"
                          : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {b.status === "Approved"
                        ? "Currently Borrowed"
                        : "Reserved (Pending)"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Close
          </button>
          <button
            type="button"
            disabled={isFacilityDisabled}
            onClick={() => {
              onClose();
              onRequestFacility(facility, selectedDay);
            }}
            className="cursor-pointer rounded-xl bg-[#dca03a] px-4 py-2 text-xs font-bold text-[#141926] transition hover:bg-[#c78d28] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
          >
            {facility.condition === "Under Maintenance"
              ? "Under Maintenance"
              : facility.condition === "Needs Repair"
              ? "Needs Repair"
              : isFacilityDisabled
              ? "Currently Unavailable"
              : "Request Facility"}
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document === "undefined") return null;
  return createPortal(modalContent, document.body);
}
