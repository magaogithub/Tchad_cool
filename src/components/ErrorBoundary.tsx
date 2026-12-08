import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'Erreur inattendue dans le module.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-6 m-6 rounded-lg border border-[#D9534F]/40 bg-white dark:bg-[#162421] text-[#111C1A] dark:text-[#F5F7F5]">
          <h2 className="text-lg font-semibold text-[#D9534F] mb-2">
            Incident technique intercepté
          </h2>
          <p className="text-sm opacity-80 mb-4 font-mono break-all">
            {this.state.errorMessage}
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, errorMessage: '' })}
            className="px-4 py-2 text-sm font-medium rounded-md bg-[#123D32] text-white hover:bg-[#247A58] transition-colors"
          >
            Réinitialiser la vue
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
