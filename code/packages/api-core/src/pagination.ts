import { z } from 'zod';

/**
 * A page of a long list (13 §4): the items, and the opaque cursor that asks for the next page
 * (`?cursor=`), null on the last one. Lists add their own fields, such as a summary, with
 * `.extend()`.
 */
export const cursorPage = <Item extends z.ZodType>(item: Item) =>
  z.object({ items: z.array(item), nextCursor: z.string().nullable() });

export interface CursorPage<Item> {
  items: Item[];
  nextCursor: string | null;
}
