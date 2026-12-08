import { isObjectIdOrHexString, Types } from "mongoose";

export function encodeCursor(row: { createdAt: Date; _id: Types.ObjectId }) {
  return `${row.createdAt.getTime()}_${row._id}`;
}

export function parseCursor(value: unknown) {
  if (typeof value !== "string") return null;
  const [timestamp, id, extra] = value.split("_");
  const date = new Date(Number(timestamp));
  if (!timestamp || !id || extra !== undefined || !isObjectIdOrHexString(id) || !Number.isFinite(date.getTime())) return null;
  return [
    { createdAt: { $lt: date } },
    { createdAt: date, _id: { $lt: new Types.ObjectId(id) } },
  ];
}
