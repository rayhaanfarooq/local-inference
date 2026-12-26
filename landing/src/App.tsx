import { Nav } from "./components/Nav";
import { Hero } from "./components/Hero";
import { HowItStarts, Stats, WhyLocal } from "./components/WhyLocal";
import { EngineConsole } from "./components/EngineConsole";
import { VramPlanner } from "./components/VramPlanner";
import { ApiSection } from "./components/ApiSection";
import { Architecture } from "./components/Architecture";
import { CallToAction, Footer, Roadmap } from "./components/Roadmap";

export default function App() {
  return (
    <>
      <Nav />
      <main>
        <Hero />
        <HowItStarts />
        <Stats />
        <WhyLocal />
        <EngineConsole />
        <VramPlanner />
        <ApiSection />
        <Architecture />
        <Roadmap />
        <CallToAction />
      </main>
      <Footer />
    </>
  );
}
