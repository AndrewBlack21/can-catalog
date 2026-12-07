import { Link } from "react-router-dom";
import companyLogo from "../assets/can-logo-outline.svg";
import ChristmasGarland from "./ChristmasGarland.jsx";

export default function Header() {
  return (
    <header className="site-header">
      <ChristmasGarland />
      <Link to="/" className="brand">
        <img className="brand-logo" src={companyLogo} alt="CAN Group" />
        <span>
          <strong>CAN GROUP</strong>
          <small>IMPRESSÃO 3D · PERSONALIZADOS</small>
        </span>
      </Link>
    </header>
  );
}
