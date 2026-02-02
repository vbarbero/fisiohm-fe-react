import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { listAppointmentsByRange } from "../../../api/agendaApi";
import { AgendaFilters, Appointment, Room } from "../types";
import { slotColor } from "../colorScale";

const ROOM_CAPACITY: Record<Room, number> = {
  FISIO_1: 1,
  FISIO_2: 1,
  PILATES: 3,
};

type Props = {
  filters: AgendaFilters;
  rooms: Room[];
  onPickDate?: (date: string) => void; // si AgendaPage quiere manejar el cambio de vista

  // ✅ hour y room opcionales para poder crear "solo por día"
  onCreateAppointment?: (preset: {
    date: string;
    hour?: number;
    room?: Room;
    patientId?: string;
    physioUserId?: string;
  }) => void;
};

export function WeekView({ filters, rooms, onPickDate, onCreateAppointment }: Props) {
  const nav = useNavigate();

  const focusDate = filters.date;
  const [weekStart, setWeekStart] = useState<string>(() => weekStartMonday(focusDate));

  // sincroniza si cambia date desde fuera
  useEffect(() => {
    setWeekStart(weekStartMonday(focusDate));
  }, [focusDate]);

  const weekDays = useMemo(() => {
    // Lunes..Viernes
    const out: string[] = [];
    const d0 = parseYmd(weekStart);
    for (let i = 0; i < 5; i++) {
      const dt = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + i);
      out.push(toYmd(dt));
    }
    return out;
  }, [weekStart]);

  const dateFrom = weekDays[0];
  const dateTo = weekDays[4];

  const { hourFrom, hourTo, hours } = useMemo(() => {
    const defFrom = 8;
    const defTo = 21;

    const hf = typeof filters.hourFrom === "number" ? filters.hourFrom : defFrom;
    const ht = typeof filters.hourTo === "number" ? filters.hourTo : defTo;

    const from = clampInt(Math.min(hf, ht), 8, 21);
    const to = clampInt(Math.max(hf, ht), 8, 21);

    const list: number[] = [];
    for (let h = from; h <= to; h++) list.push(h);

    return { hourFrom: from, hourTo: to, hours: list };
  }, [filters.hourFrom, filters.hourTo]);

  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<Appointment[]>([]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const res = await listAppointmentsByRange({ dateFrom, dateTo });
      setLoading(false);
      if (res.ok) setItems(res.data);
      else alert(res.error);
    })();
  }, [dateFrom, dateTo]);

  // Filtrado general + rooms
  const filtered = useMemo(() => {
    return items.filter((a) => {
      if (a.date < dateFrom || a.date > dateTo) return false;
      if (a.hour < hourFrom || a.hour > hourTo) return false;

      if (filters.patientId && a.patientId !== filters.patientId) return false;
      if (filters.physioUserId && a.physioUserId !== filters.physioUserId) return false;

      if (!rooms.includes(a.room)) return false;
      return true;
    });
  }, [items, dateFrom, dateTo, hourFrom, hourTo, filters.patientId, filters.physioUserId, rooms]);

  // Index: date -> hour -> room -> appointments[]
  const byDateHourRoom = useMemo(() => {
    const map = new Map<string, Map<number, Map<Room, Appointment[]>>>();

    for (const a of filtered) {
      if (!map.has(a.date)) map.set(a.date, new Map());
      const byHour = map.get(a.date)!;

      if (!byHour.has(a.hour)) byHour.set(a.hour, new Map());
      const byRoom = byHour.get(a.hour)!;

      if (!byRoom.has(a.room)) byRoom.set(a.room, []);
      byRoom.get(a.room)!.push(a);
    }

    // orden dentro de slot
    for (const [, byHour] of map) {
      for (const [, byRoom] of byHour) {
        for (const [room, arr] of byRoom) {
          byRoom.set(room, [...arr].sort((x, y) => x.patientId.localeCompare(y.patientId)));
        }
      }
    }

    return map;
  }, [filtered]);

  const roomLabels: Record<Room, string> = {
    FISIO_1: "Fisio 1",
    FISIO_2: "Fisio 2",
    PILATES: "Pilates",
  };

  const goDay = (date: string) => {
    if (onPickDate) return onPickDate(date);
    nav("/agenda", { state: { view: "DAY", date } });
  };

  // ✅ crear cita por slot (día + hora + sala)
  const createFromSlot = (date: string, hour: number, room: Room) => {
    const preset = {
      date,
      hour,
      room,
      patientId: filters.patientId || undefined,
      physioUserId: filters.physioUserId || undefined,
    };
    if (onCreateAppointment) return onCreateAppointment(preset);
    alert("Crear cita (preset slot):\n" + JSON.stringify(preset, null, 2));
  };

  // ✅ crear cita por día (solo fecha; sin hora)
  const createFromDay = (date: string) => {
    const preset = {
      date,
      patientId: filters.patientId || undefined,
      physioUserId: filters.physioUserId || undefined,
    };
    if (onCreateAppointment) return onCreateAppointment(preset);
    alert("Crear cita (preset día):\n" + JSON.stringify(preset, null, 2));
  };

  const goPrevWeek = () => setWeekStart(addDays(weekStart, -7));
  const goNextWeek = () => setWeekStart(addDays(weekStart, 7));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {/* Header semana */}
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button onClick={goPrevWeek}>◀</button>
          <div style={{ fontWeight: 900, fontSize: 16 }}>
            Semana {formatRangeLabel(weekDays[0], weekDays[4])}
          </div>
          <button onClick={goNextWeek}>▶</button>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ opacity: 0.75, fontSize: 13 }}>
            Horas: {hourFrom}:00–{hourTo}:00 · Salas: {rooms.map((r) => roomLabels[r]).join(", ")}
            {filters.patientId ? ` · Paciente: ${filters.patientId}` : ""}
            {filters.physioUserId ? ` · Fisio: ${filters.physioUserId}` : ""}
          </div>
          {loading && <div style={{ opacity: 0.75 }}>Cargando…</div>}
        </div>
      </div>

      {/* Tabla */}
      <div style={{ border: "1px solid rgba(0,0,0,.12)", borderRadius: 12, overflow: "hidden" }}>
        {/* Header row */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `80px repeat(5, minmax(180px, 1fr))`,
            background: "#fafafa",
            borderBottom: "1px solid rgba(0,0,0,.08)",
          }}
        >
          <div style={th}>Hora</div>

          {/* ✅ cabecera por día: click para ver día + botón "+" para crear (solo fecha) */}
          {weekDays.map((d) => (
            <div
              key={d}
              style={{
                padding: "10px 10px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <button
                onClick={() => goDay(d)}
                style={dayHeaderBtn}
                title="Click para ver el día"
              >
                <div style={{ fontWeight: 900 }}>{weekdayShort(d)} {d.slice(8, 10)}</div>
                <div style={{ fontSize: 12, opacity: 0.75 }}>{d.slice(5, 7)}/{d.slice(0, 4)}</div>
              </button>

              <button
                onClick={() => createFromDay(d)}
                style={dayPlusBtn}
                title="Añadir cita (solo fecha)"
              >
                +
              </button>
            </div>
          ))}
        </div>

        {/* Rows hours */}
        {hours.map((h) => (
          <div
            key={h}
            style={{
              display: "grid",
              gridTemplateColumns: `80px repeat(5, minmax(180px, 1fr))`,
              borderBottom: "1px solid rgba(0,0,0,.06)",
              minHeight: 78,
              background: "#fff",
            }}
          >
            <div style={tdHour}>{pad2(h)}:00</div>

            {weekDays.map((d) => {
              const roomBlocks = rooms.map((room) => {
                const cap = ROOM_CAPACITY[room];
                const apps = byDateHourRoom.get(d)?.get(h)?.get(room) ?? [];
                const count = apps.length;
                const bg = slotColor(room, count, cap);

                return (
                  <div
                    key={room}
                    style={{
                      display: "flex",
                      alignItems: "stretch",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "6px 8px",
                      borderRadius: 10,
                      background: bg,
                      border: "1px solid rgba(0,0,0,.10)",
                      minHeight: 42,
                    }}
                    title={`${roomLabels[room]} · ${count}/${cap}`}
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0, flex: 1 }}>
                      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        <span style={{ fontWeight: 900, fontSize: 12, opacity: 0.9 }}>{roomLabels[room]}</span>
                        <span style={{ fontSize: 12, opacity: 0.85 }}>
                          {room === "PILATES" ? `${count}/${cap}` : count ? "Ocupado" : "Libre"}
                        </span>
                      </div>

                      {apps.length === 0 ? (
                        <div style={{ fontSize: 12, opacity: 0.75 }}>—</div>
                      ) : (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {apps.slice(0, room === "PILATES" ? 3 : 1).map((a) => {
                            const highlightPatient = !!filters.patientId && a.patientId === filters.patientId;
                            return (
                              <button
                                key={a.id}
                                onClick={() => nav(`/pacientes/${a.patientId}`)}
                                style={{
                                  ...chip,
                                  background: highlightPatient ? "rgba(255,255,255,.92)" : "rgba(255,255,255,.72)",
                                  border: highlightPatient
                                    ? "2px solid rgba(0,0,0,.35)"
                                    : "1px solid rgba(0,0,0,.14)",
                                }}
                                title="Ir al paciente"
                              >
                                {a.patientId}
                              </button>
                            );
                          })}
                          {apps.length > (room === "PILATES" ? 3 : 1) && (
                            <span style={{ ...chip, opacity: 0.85 }}>+{apps.length - (room === "PILATES" ? 3 : 1)}</span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* botón + por slot (mantengo, porque es útil en semana) */}
                    <button
                      onClick={() => createFromSlot(d, h, room)}
                      style={plusBtn}
                      title="Añadir cita aquí (fecha + hora)"
                    >
                      +
                    </button>
                  </div>
                );
              });

              return (
                <div key={d} style={{ padding: 8, display: "flex", flexDirection: "column", gap: 8 }}>
                  {roomBlocks}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <LegendItem color={slotColor("FISIO_1", 0, 1)} label="Fisio libre" />
        <LegendItem color={slotColor("FISIO_1", 1, 1)} label="Fisio ocupado" />
        <LegendItem color={slotColor("PILATES", 0, 3)} label="Pilates 0/3" />
        <LegendItem color={slotColor("PILATES", 1, 3)} label="Pilates 1/3" />
        <LegendItem color={slotColor("PILATES", 2, 3)} label="Pilates 2/3" />
        <LegendItem color={slotColor("PILATES", 3, 3)} label="Pilates 3/3" />
      </div>
    </div>
  );
}

/* ---------------- UI styles ---------------- */

const th: React.CSSProperties = {
  padding: "10px 10px",
  fontWeight: 900,
  fontSize: 13,
  opacity: 0.85,
};

const dayHeaderBtn: React.CSSProperties = {
  border: "none",
  background: "transparent",
  cursor: "pointer",
  padding: 0,
  textAlign: "left",
  flex: 1,
  minWidth: 0,
};

const dayPlusBtn: React.CSSProperties = {
  borderRadius: 10,
  padding: "6px 10px",
  border: "1px solid rgba(0,0,0,.18)",
  background: "rgba(255,255,255,.9)",
  cursor: "pointer",
  fontWeight: 900,
  lineHeight: 1,
};

const tdHour: React.CSSProperties = {
  padding: "10px 10px",
  fontWeight: 900,
  borderRight: "1px solid rgba(0,0,0,.08)",
  background: "#fff",
};

const plusBtn: React.CSSProperties = {
  alignSelf: "flex-start",
  borderRadius: 10,
  padding: "6px 10px",
  border: "1px solid rgba(0,0,0,.18)",
  background: "rgba(255,255,255,.7)",
  cursor: "pointer",
  fontWeight: 900,
  lineHeight: 1,
};

const chip: React.CSSProperties = {
  fontSize: 12,
  padding: "2px 8px",
  borderRadius: 999,
  border: "1px solid rgba(0,0,0,.14)",
  background: "rgba(255,255,255,.72)",
  cursor: "pointer",
  maxWidth: "100%",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

/* ---------------- Legend ---------------- */

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <span
        style={{
          width: 14,
          height: 14,
          borderRadius: 4,
          background: color,
          border: "1px solid rgba(0,0,0,.12)",
        }}
      />
      <span style={{ fontSize: 13, opacity: 0.85 }}>{label}</span>
    </div>
  );
}

/* ---------------- Utils ---------------- */

function clampInt(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Math.floor(n)));
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function parseYmd(ymd: string) {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(5, 7)) - 1;
  const d = Number(ymd.slice(8, 10));
  return new Date(y, m, d);
}

function toYmd(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDays(ymd: string, days: number) {
  const dt = parseYmd(ymd);
  const d2 = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + days);
  return toYmd(d2);
}

function weekStartMonday(ymd: string) {
  const dt = parseYmd(ymd);
  const dow = dt.getDay(); // 0 Domingo ... 6 Sábado
  const delta = dow === 0 ? -6 : 1 - dow; // lleva a lunes
  const monday = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + delta);
  return toYmd(monday);
}

function weekdayShort(ymd: string) {
  const dt = parseYmd(ymd);
  const dow = dt.getDay(); // 0..6
  const names = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
  return names[dow];
}

function formatRangeLabel(fromYmd: string, toYmdStr: string) {
  // DD/MM – DD/MM/YYYY
  const fm = fromYmd.slice(5, 7);
  const fd = fromYmd.slice(8, 10);

  const ty = toYmdStr.slice(0, 4);
  const tm = toYmdStr.slice(5, 7);
  const td = toYmdStr.slice(8, 10);

  return `${fd}/${fm} – ${td}/${tm}/${ty}`;
}
