"use client";

import Lenis from "lenis";
import { useEffect } from "react";
import { BootLoader } from "@/components/brand/loaders";
import { Hero } from "./hero";
import { LandingNav } from "./nav";
import { ProctorDemo } from "./proctor-demo";
import { Final, Grading, HowItWorks, Numbers, Roles, Ticker } from "./sections";

export function Landing() {
  // Smooth, inertial scrolling for the landing page only
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const lenis = new Lenis({ duration: 1.1, anchors: { offset: -80 } });
    let frame = requestAnimationFrame(function raf(time) {
      lenis.raf(time);
      frame = requestAnimationFrame(raf);
    });
    return () => {
      cancelAnimationFrame(frame);
      lenis.destroy();
    };
  }, []);

  return (
    <>
      <BootLoader />
      <LandingNav />
      <main>
        <Hero />
        <Ticker />
        <Numbers />
        <HowItWorks />
        <ProctorDemo />
        <Grading />
        <Roles />
        <Final />
      </main>
    </>
  );
}
