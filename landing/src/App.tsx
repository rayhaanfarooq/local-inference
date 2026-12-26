import { Nav } from "./components/Nav";
import { Hero } from "./components/Hero";
import { Stats, WhyLocal } from "./components/WhyLocal";

export default function App() {
  return (
    <>
      <Nav />
      <main>
        <Hero />
        <Stats />
        <WhyLocal />
      </main>
    </>
  );
}
