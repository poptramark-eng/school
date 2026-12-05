import type { Metadata } from "next";
import Link from "next/link";
import { PasswordRecoveryForm } from "./PasswordRecoveryForm";
export const metadata:Metadata={title:"Reset password"};
export default function ForgotPasswordPage(){return <main className="auth-shell"><header className="topbar"><Link className="wordmark" href="/">SOFTFLIX</Link><span className="product-label">Assessment Platform</span></header><PasswordRecoveryForm/><footer className="page-footer"><span>Softflix Assessment Platform</span><span>Account recovery</span></footer></main>;}