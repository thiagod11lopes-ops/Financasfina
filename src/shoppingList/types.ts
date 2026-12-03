export type ShoppingListItem = {
  id: string;
  name: string;
  done: boolean;
  createdAt: number;
};

export type ShoppingListPersisted = {
  version: 1;
  items: ShoppingListItem[];
};
