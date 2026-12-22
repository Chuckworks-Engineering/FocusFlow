import { describe, expect, it } from "vitest";
import { datePickerMonth, pickedDate } from "../datePicker";

describe("datePickerMonth", () => {
  const now = new Date(2026, 11, 22, 9, 30); // Tue 22 Dec 2026

  it("shows whole weeks from the locale week start, with the month title", () => {
    const m = datePickerMonth(new Date(2026, 11, 1), 1, null, now);
    expect(m.title).toBe("December 2026");
    expect(m.weekdays).toEqual([
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
      "Sun",
    ]);
    expect(m.weeks.every((w) => w.length === 7)).toBe(true);
    // 1 Dec 2026 is a Tuesday: the grid starts on Monday 30 Nov.
    expect(m.weeks[0][0]).toMatchObject({
      key: "2026-11-30",
      day: 30,
      inMonth: false,
    });
    expect(m.weeks[0][1]).toMatchObject({
      key: "2026-12-01",
      day: 1,
      inMonth: true,
    });
    // 31 Dec is a Thursday: the grid ends on Sunday 3 Jan.
    expect(m.weeks[m.weeks.length - 1][6]).toMatchObject({
      key: "2027-01-03",
      inMonth: false,
    });
  });

  it("starts on Sunday when the locale does", () => {
    const m = datePickerMonth(new Date(2026, 11, 15), 0, null, now);
    expect(m.weekdays[0]).toBe("Sun");
    expect(m.weeks[0][0].key).toBe("2026-11-29");
  });

  it("marks today and the selected day", () => {
    const m = datePickerMonth(
      new Date(2026, 11, 1),
      1,
      new Date(2026, 11, 24, 17, 0),
      now,
    );
    const cells = m.weeks.flat();
    expect(cells.filter((c) => c.today).map((c) => c.key)).toEqual([
      "2026-12-22",
    ]);
    expect(cells.filter((c) => c.selected).map((c) => c.key)).toEqual([
      "2026-12-24",
    ]);
  });

  it("marks nothing selected when the date is in another month", () => {
    const m = datePickerMonth(
      new Date(2026, 9, 1),
      1,
      new Date(2026, 11, 24),
      now,
    );
    expect(m.weeks.flat().some((c) => c.selected)).toBe(false);
  });
});

describe("pickedDate", () => {
  it("keeps the time of the current date", () => {
    const d = pickedDate(
      new Date(2027, 0, 5),
      new Date(2026, 11, 24, 17, 45),
      "09:00",
    );
    expect([
      d.getFullYear(),
      d.getMonth(),
      d.getDate(),
      d.getHours(),
      d.getMinutes(),
    ]).toEqual([2027, 0, 5, 17, 45]);
  });

  it("uses the default time when the field is empty", () => {
    const d = pickedDate(new Date(2027, 0, 5, 13, 0), null, "17:00");
    expect([d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()]).toEqual(
      [5, 17, 0, 0],
    );
  });
});
