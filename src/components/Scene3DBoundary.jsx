import React from 'react';

// Keeps a failing 3D scene inside its own box: the rest of the page stays alive and the static picture is shown.
export default class Scene3DBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.warn('3D scene unavailable, showing the static picture instead:', error?.message || error);
    this.props.onFail?.(error);
  }

  render() {
    return this.state.failed ? this.props.fallback ?? null : this.props.children;
  }
}
