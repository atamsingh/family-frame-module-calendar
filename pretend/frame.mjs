// A stand-in for the frame, for the tests of the server half.
import start from "../server.js";

/** A copy like the database gives: the same, with the fields in another order. */
const copy = (value) => JSON.parse(JSON.stringify(value) ?? "null", (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse()) : v));
export const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** The server half, started. `answers` is everything it ever said, to a screen or an assistant. Give it another one to start that again. */
export async function open({ kept = new Map(), secrets = new Map(), shared = [], people = [{ id: "a", name: "Sam", color: "#b4552d" }], timezone = "America/New_York" } = {}) {
  let refreshed = 0;
  const answers = [], world = { people, timezone };
  const box = (map) => ({
    get: async (key) => (map.has(key) ? copy(map.get(key)) : undefined), put: async (key, value) => void map.set(key, copy(value)),
    list: async () => [...map].map(([key, value]) => ({ key, value: copy(value) })), delete: async (key) => void map.delete(key),
  });
  const rails = { store: box(kept), secrets: box(secrets), shared: { list: async () => shared }, on: () => {}, people: async () => world.people, timezone: async () => world.timezone, refresh: () => refreshed++ };
  const server = await start(rails);
  const call = async (path, body, headers) => {
    const r = await server.fetch(new Request(`http://frame/${path}`, { headers, ...(body && { method: "POST", body: JSON.stringify(body) }) }));
    const text = await r.text();
    answers.push(text);
    return { status: r.status, ...JSON.parse(text) };
  };
  const act = async (name, input = {}) => { const said = await server.actions[name](input, { person: "a", name: "Claude" }); answers.push(JSON.stringify(said)); return said; };
  return { call, act, kept, secrets, answers, world, rails, refreshed: () => refreshed, stop: () => server.stop() };
}
