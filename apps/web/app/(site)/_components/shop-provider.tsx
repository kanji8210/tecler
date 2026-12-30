"use client";
import { createContext, useContext, useEffect, useReducer, type Dispatch, type ReactNode } from "react";
import { shopReducer, START, waiting, type Action, type Shop } from "../_lib/shop";

const Ctx = createContext<{ shop: Shop; dispatch: Dispatch<Action> } | null>(null);

export function ShopProvider({ children }: { children: ReactNode }) {
  const [shop, dispatch] = useReducer(shopReducer, START);
  const queue = waiting(shop).length;

  // Back online, waiting sales go up one after another, slowly enough to watch.
  useEffect(() => {
    if (!shop.online || queue === 0) return;
    const t = setTimeout(() => dispatch({ type: "syncOne" }), 450);
    return () => clearTimeout(t);
  }, [shop.online, queue]);

  return <Ctx.Provider value={{ shop, dispatch }}>{children}</Ctx.Provider>;
}

export function useShop() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useShop needs ShopProvider");
  return v;
}
