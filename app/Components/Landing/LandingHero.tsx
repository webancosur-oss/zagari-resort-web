import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "reicon-react";

import { CLUB } from "./landing.data";

import styles from "./LandingHero.module.css";

const IMAGEN = "/assets/images/heroes/piscina-infinita-montanas.webp";

interface LandingHeroProps {
  lugar?: string;
  parrafo?: string;
  primario?: { label: string; href: string };
}

/** Cabecera de Experiencias: la piscina infinita frente a las montañas. */
export default function LandingHero({
  lugar = "San Ramón · Selva Central",
  parrafo = "Vive diferente en San Ramón. Un club privado de naturaleza, descanso y experiencias.",
  primario = { label: "Hazte socio", href: "/membresias" },
}: LandingHeroProps) {
  return (
    <section className={styles.section}>
      <div className={styles.tarjeta}>
        <div className={styles.media}>
          <Image
            src={IMAGEN}
            alt="Piscina de borde infinito de Zagari Resort Club con cascada, frente a las montañas de San Ramón"
            fill
            preload
            sizes="(min-width: 1240px) 1240px, 100vw"
            className={styles.imagen}
          />
        </div>

        <span className={styles.velo} aria-hidden="true" />

        <h1 className={`display ${styles.titulo} ${styles.fadeRise}`}>
          Más cerca de <span className={styles.salto}>lo natural</span>
        </h1>

        <div className={`${styles.lateral} ${styles.fadeRiseDelay}`}>
          <p className={styles.lugar}>{lugar}</p>
          <p className={styles.parrafo}>{parrafo}</p>

          <div className={styles.acciones}>
            <Link href={primario.href} className={styles.primario}>
              {primario.label}
            </Link>

            <a
              href={CLUB.whatsapp}
              className={styles.secundario}
              target="_blank"
              rel="noopener noreferrer"
            >
              WhatsApp
              <ArrowUpRight size={16} aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>

    </section>
  );
}
