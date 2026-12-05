import AuthenticationServices
import Foundation

/// App SSO identity-provider extension — authorization request handler principal.
@objc(AuthenticationServicesHandler)
class AuthenticationServicesHandler: NSObject,
  ASAuthorizationProviderExtensionAuthorizationRequestHandler
{
  func beginAuthorization(
    with request: ASAuthorizationProviderExtensionAuthorizationRequest
  ) {
    // Let the request through until the identity provider flow is wired up.
    request.doNotHandle()
  }

  func cancelAuthorization(
    with request: ASAuthorizationProviderExtensionAuthorizationRequest
  ) {}
}
