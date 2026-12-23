// The bundle every Tinoleaf server embeds: the panel with nothing added. A host application writes its own entry like
// this one, with its options (src/index.ts).
import "./styles.css";
import { mount } from "./mount";

mount({});
