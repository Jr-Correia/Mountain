import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterEach } from "bun:test";

GlobalRegistrator.register();

// @testing-library/react não faz cleanup automático sob bun:test, por isso o DOM
// renderizado vaza entre ficheiros e provoca colisões "found multiple elements".
// Importado DINAMICAMENTE só depois de registar o happy-dom — um import estático
// seria içado (hoisted) e o react-dom inicializaria sem DOM, partindo tudo.
const { cleanup } = await import("@testing-library/react");
afterEach(() => cleanup());
