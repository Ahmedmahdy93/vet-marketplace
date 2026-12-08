/** The parts of Google Identity Services and Sign in with Apple JS that the sign-in pages use. */

interface GoogleCredentialResponse {
  /** The ID token (a JWT) for our client id. */
  readonly credential: string;
}

interface GoogleIdConfiguration {
  client_id: string;
  callback: (response: GoogleCredentialResponse) => void;
  nonce?: string;
  ux_mode?: 'popup' | 'redirect';
}

interface GoogleButtonConfiguration {
  type?: 'standard' | 'icon';
  theme?: 'outline' | 'filled_blue' | 'filled_black';
  size?: 'large' | 'medium' | 'small';
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
  shape?: 'rectangular' | 'pill';
  logo_alignment?: 'left' | 'center';
  width?: number;
  locale?: string;
}

interface AppleAuthConfig {
  clientId: string;
  scope: string;
  redirectURI: string;
  usePopup: boolean;
  nonce?: string;
}

interface AppleSignInResponse {
  authorization: { id_token: string; code: string };
  /** Only on the person's first sign-in with Apple. */
  user?: { name?: { firstName?: string; lastName?: string }; email?: string };
}

interface Window {
  google?: {
    accounts: {
      id: {
        initialize(config: GoogleIdConfiguration): void;
        renderButton(parent: HTMLElement, options: GoogleButtonConfiguration): void;
      };
    };
  };
  AppleID?: {
    auth: {
      init(config: AppleAuthConfig): void;
      signIn(): Promise<AppleSignInResponse>;
    };
  };
}
