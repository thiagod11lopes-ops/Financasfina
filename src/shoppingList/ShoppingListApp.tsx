import { useMemo, useState, type FormEvent } from "react";
import { IconTrash } from "../components/Icons";
import { ShoppingListProvider, useShoppingList } from "./ShoppingListContext";
import "./shoppingList.css";

function goHome() {
  const base = import.meta.env.BASE_URL || "/";
  const prefix = base.endsWith("/") ? base : `${base}/`;
  window.history.pushState({}, "", prefix);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function ShoppingListPage() {
  const { items, pendingCount, addItem, toggleItem, removeItem, clearDone, clearAll } =
    useShoppingList();
  const [draft, setDraft] = useState("");
  const [dupHint, setDupHint] = useState(false);

  const pending = useMemo(() => items.filter((i) => !i.done), [items]);
  const done = useMemo(() => items.filter((i) => i.done), [items]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const ok = addItem(draft);
    if (!ok && draft.trim()) {
      setDupHint(true);
      window.setTimeout(() => setDupHint(false), 1800);
      return;
    }
    setDraft("");
    setDupHint(false);
  }

  return (
    <div className="shop-page">
      <div className="shop-top">
        <button type="button" className="shop-back" onClick={goHome}>
          Voltar
        </button>
        <h1 className="shop-title">Lista de compras</h1>
        <span className="shop-top__badge" title="Itens pendentes">
          {pendingCount}
        </span>
      </div>

      <p className="shop-lead">
        Itens guardados na sua conta Google, junto com o restante do Finanças.
      </p>

      <form className="shop-add" onSubmit={submit}>
        <label className="visually-hidden" htmlFor="shop-item-name">
          Novo item
        </label>
        <input
          id="shop-item-name"
          className="input shop-add__input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ex.: leite, pão, arroz…"
          autoComplete="off"
        />
        <button type="submit" className="btn btn-primary shop-add__btn" disabled={!draft.trim()}>
          Adicionar
        </button>
      </form>
      {dupHint ? <p className="shop-dup">Esse item já está na lista.</p> : null}

      <section className="shop-section" aria-label="Pendentes">
        <div className="shop-section__head">
          <h2>A comprar</h2>
          {done.length > 0 ? (
            <button type="button" className="shop-link-btn" onClick={clearDone}>
              Limpar comprados
            </button>
          ) : null}
        </div>
        {pending.length === 0 ? (
          <p className="shop-empty">Nenhum item pendente.</p>
        ) : (
          <ul className="shop-list">
            {pending.map((item) => (
              <li key={item.id} className="shop-item">
                <label className="shop-item__main">
                  <input
                    type="checkbox"
                    checked={false}
                    onChange={() => toggleItem(item.id)}
                    aria-label={`Marcar ${item.name} como comprado`}
                  />
                  <span>{item.name}</span>
                </label>
                <button
                  type="button"
                  className="icon-btn icon-btn--danger"
                  onClick={() => removeItem(item.id)}
                  aria-label={`Excluir ${item.name}`}
                  title="Excluir"
                >
                  <IconTrash aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {done.length > 0 ? (
        <section className="shop-section" aria-label="Comprados">
          <div className="shop-section__head">
            <h2>Comprados</h2>
          </div>
          <ul className="shop-list">
            {done.map((item) => (
              <li key={item.id} className="shop-item shop-item--done">
                <label className="shop-item__main">
                  <input
                    type="checkbox"
                    checked
                    onChange={() => toggleItem(item.id)}
                    aria-label={`Desmarcar ${item.name}`}
                  />
                  <span>{item.name}</span>
                </label>
                <button
                  type="button"
                  className="icon-btn icon-btn--danger"
                  onClick={() => removeItem(item.id)}
                  aria-label={`Excluir ${item.name}`}
                  title="Excluir"
                >
                  <IconTrash aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {items.length > 0 ? (
        <button
          type="button"
          className="shop-clear-all"
          onClick={() => {
            if (window.confirm("Apagar todos os itens da lista?")) clearAll();
          }}
        >
          Esvaziar lista
        </button>
      ) : null}
    </div>
  );
}

export function ShoppingListApp() {
  return (
    <ShoppingListProvider>
      <div className="shop-shell">
        <ShoppingListPage />
      </div>
    </ShoppingListProvider>
  );
}
