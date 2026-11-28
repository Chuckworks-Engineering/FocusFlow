/** Jest stand-in for ReanimatedSwipeable (see jest.setup.js): renders children, records props by testID. */
const React = require('react');

const swipeables = new Map();

function Swipeable(props) {
  const { testID, children, ref } = props;
  swipeables.set(testID, props);
  React.useImperativeHandle(ref, () => ({ close() {}, openLeft() {}, openRight() {}, reset() {} }), []);
  return children;
}

module.exports = {
  __esModule: true,
  default: Swipeable,
  SwipeDirection: { LEFT: 'left', RIGHT: 'right' },
  swipeables,
};
